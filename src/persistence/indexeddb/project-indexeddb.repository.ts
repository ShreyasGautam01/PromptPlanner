import { migrateProjectBrief } from '../../domain/project/project.migrations';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';
import {
  createProjectRevisionHistoryEntry,
  createProjectRevisionBaselineEntry,
  ProjectHistoryRecordSchema,
  ProjectExportHistoryEntrySchema,
  projectRevisionHistoryId,
  type ProjectExportHistoryEntry,
  type ProjectHistoryRecord,
} from '../../domain/project/project-history';
import {
  ProjectRepositoryError,
  type ProjectRepository,
} from '../../application/ports/project.repository';

export const PROJECT_DATABASE_NAME = 'promptplanner';
export const PROJECT_DATABASE_VERSION = 2;
export const PROJECT_OBJECT_STORE = 'projects';
export const PROJECT_HISTORY_OBJECT_STORE = 'projectHistory';
export const PROJECT_HISTORY_PROJECT_INDEX = 'by-project';

export interface IndexedDbProjectRepositoryOptions {
  /** Injectable so tests can use an isolated IndexedDB implementation. */
  factory?: IDBFactory | null;
  databaseName?: string;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The IndexedDB request failed.'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('The IndexedDB transaction was aborted.'));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('The IndexedDB transaction failed.'));
  });
}

function getSchemaVersion(record: unknown): number | undefined {
  if (typeof record !== 'object' || record === null || !('schemaVersion' in record)) {
    return undefined;
  }

  const version = record.schemaVersion;
  return typeof version === 'number' ? version : undefined;
}

function parseStoredProject(record: unknown): ProjectBrief {
  try {
    return migrateProjectBrief(record);
  } catch (error) {
    throw new ProjectRepositoryError(
      'invalid_record',
      'A saved project is invalid or uses an unsupported schema version. Its stored record was left untouched.',
      { cause: error },
    );
  }
}

function parseStoredHistoryRecord(record: unknown): ProjectHistoryRecord {
  try {
    return ProjectHistoryRecordSchema.parse(record);
  } catch (error) {
    throw new ProjectRepositoryError(
      'invalid_record',
      'A project history record is invalid. Its stored record was left untouched.',
      { cause: error },
    );
  }
}

function projectsAreEqual(left: ProjectBrief, right: ProjectBrief): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validateRevisionSnapshot(record: unknown, project: ProjectBrief): void {
  const parsed = parseStoredHistoryRecord(record);
  if (
    parsed.kind !== 'revision' ||
    parsed.projectId !== project.id ||
    parsed.revision !== project.revision ||
    !projectsAreEqual(parsed.snapshot, project)
  ) {
    throw new ProjectRepositoryError(
      'invalid_record',
      'The stored revision snapshot does not match the saved project revision.',
    );
  }
}

/**
 * Browser IndexedDB adapter for the ProjectRepository port.
 *
 * Project snapshots and export events are written to a separate history store.
 * Project updates and their matching history snapshots commit in one
 * transaction, so the current project cannot advance without its history.
 */
export class IndexedDbProjectRepository implements ProjectRepository {
  private readonly factory: IDBFactory | null;
  private readonly databaseName: string;
  private databasePromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbProjectRepositoryOptions = {}) {
    this.factory = options.factory === undefined ? (globalThis.indexedDB ?? null) : options.factory;
    this.databaseName = options.databaseName ?? PROJECT_DATABASE_NAME;
  }

  async list(): Promise<ProjectBrief[]> {
    const records = await this.transact('readonly', (store) =>
      requestResult<unknown[]>(store.getAll()),
    );
    const projects = records.map(parseStoredProject);
    const migratedProjects = projects.filter((project, index) => {
      return getSchemaVersion(records[index]) !== project.schemaVersion;
    });

    if (migratedProjects.length > 0) {
      await this.transact('readwrite', (store) =>
        Promise.all(migratedProjects.map((project) => requestResult(store.put(project)))).then(
          () => undefined,
        ),
      );
    }

    await this.ensureRevisionBaselines(projects);
    return projects;
  }

  async get(projectId: string): Promise<ProjectBrief | null> {
    const record = await this.transact('readonly', (store) =>
      requestResult<unknown | undefined>(store.get(projectId)),
    );

    if (record === undefined) {
      return null;
    }

    const project = parseStoredProject(record);

    if (getSchemaVersion(record) !== project.schemaVersion) {
      await this.transact('readwrite', (store) => requestResult(store.put(project)));
    }

    await this.ensureRevisionBaselines([project]);
    return project;
  }

  async save(projectInput: ProjectBrief): Promise<void> {
    let project: ProjectBrief;

    try {
      project = parseProjectBrief(projectInput);
    } catch (error) {
      throw new ProjectRepositoryError(
        'invalid_record',
        'The project was not saved because it does not match the current project schema.',
        { cause: error },
      );
    }

    await this.transactStores(
      'readwrite',
      [PROJECT_OBJECT_STORE, PROJECT_HISTORY_OBJECT_STORE],
      async (transaction) => {
        const projects = transaction.objectStore(PROJECT_OBJECT_STORE);
        const history = transaction.objectStore(PROJECT_HISTORY_OBJECT_STORE);
        const existingRecord = await requestResult<unknown | undefined>(projects.get(project.id));
        const previous = existingRecord === undefined ? null : parseStoredProject(existingRecord);

        if (previous && project.revision < previous.revision) {
          throw new ProjectRepositoryError(
            'stale_revision',
            'This project revision is older than the saved version. Reload the project before saving again.',
          );
        }

        if (previous && project.revision === previous.revision) {
          if (!projectsAreEqual(previous, project)) {
            throw new ProjectRepositoryError(
              'stale_revision',
              'The project content changed without a revision increment. Reload the project and retry the edit.',
            );
          }

          const currentHistoryId = projectRevisionHistoryId(project.id, project.revision);
          const currentHistory = await requestResult<unknown | undefined>(
            history.get(currentHistoryId),
          );
          if (currentHistory === undefined) {
            history.put(createProjectRevisionBaselineEntry(project));
          } else {
            validateRevisionSnapshot(currentHistory, project);
          }
        } else {
          if (previous) {
            const previousHistoryId = projectRevisionHistoryId(previous.id, previous.revision);
            const previousHistory = await requestResult<unknown | undefined>(
              history.get(previousHistoryId),
            );
            if (previousHistory === undefined) {
              history.put(createProjectRevisionBaselineEntry(previous));
            } else {
              validateRevisionSnapshot(previousHistory, previous);
            }
          }

          const nextHistoryId = projectRevisionHistoryId(project.id, project.revision);
          const nextHistory = await requestResult<unknown | undefined>(history.get(nextHistoryId));
          if (nextHistory === undefined) {
            history.put(createProjectRevisionHistoryEntry(previous, project));
          } else {
            validateRevisionSnapshot(nextHistory, project);
          }
        }

        projects.put(project);
      },
    );
  }

  async delete(projectId: string): Promise<void> {
    await this.transactStores(
      'readwrite',
      [PROJECT_OBJECT_STORE, PROJECT_HISTORY_OBJECT_STORE],
      async (transaction) => {
        const projects = transaction.objectStore(PROJECT_OBJECT_STORE);
        const history = transaction.objectStore(PROJECT_HISTORY_OBJECT_STORE);
        const keys = await requestResult<IDBValidKey[]>(
          history.index(PROJECT_HISTORY_PROJECT_INDEX).getAllKeys(projectId),
        );
        for (const key of keys) {
          history.delete(key);
        }
        projects.delete(projectId);
      },
    );
  }

  async listHistory(projectId: string): Promise<ProjectHistoryRecord[]> {
    const project = await this.get(projectId);
    if (!project) {
      return [];
    }

    const records = await this.transact('readonly', (store) =>
      requestResult<unknown[]>(
        store.index(PROJECT_HISTORY_PROJECT_INDEX).getAll(projectId),
      ),
      PROJECT_HISTORY_OBJECT_STORE,
    );
    return records
      .map(parseStoredHistoryRecord)
      .sort((left, right) => {
        const leftTime = left.kind === 'revision' ? left.recordedAt : left.generatedAt;
        const rightTime = right.kind === 'revision' ? right.recordedAt : right.generatedAt;
        return Date.parse(rightTime) - Date.parse(leftTime);
      });
  }

  async recordExport(recordInput: ProjectExportHistoryEntry): Promise<void> {
    let record: ProjectExportHistoryEntry;

    try {
      record = ProjectExportHistoryEntrySchema.parse(recordInput);
    } catch (error) {
      throw new ProjectRepositoryError(
        'invalid_record',
        'The export record was not saved because its metadata is invalid.',
        { cause: error },
      );
    }

    await this.transactStores(
      'readwrite',
      [PROJECT_OBJECT_STORE, PROJECT_HISTORY_OBJECT_STORE],
      async (transaction) => {
        const projects = transaction.objectStore(PROJECT_OBJECT_STORE);
        const history = transaction.objectStore(PROJECT_HISTORY_OBJECT_STORE);
        const projectRecord = await requestResult<unknown | undefined>(
          projects.get(record.projectId),
        );
        if (projectRecord === undefined) {
          throw new ProjectRepositoryError(
            'invalid_record',
            'The export cannot be added because its source project no longer exists.',
          );
        }

        const project = parseStoredProject(projectRecord);
        if (record.projectRevision > project.revision) {
          throw new ProjectRepositoryError(
            'invalid_record',
            'The export refers to a project revision that has not been saved.',
          );
        }

        const sourceRevision = await requestResult<unknown | undefined>(
          history.get(projectRevisionHistoryId(record.projectId, record.projectRevision)),
        );
        if (sourceRevision === undefined) {
          throw new ProjectRepositoryError(
            'invalid_record',
            'The source revision is not available in local history; the export was not recorded.',
          );
        }

        const parsedSource = parseStoredHistoryRecord(sourceRevision);
        if (
          parsedSource.kind !== 'revision' ||
          parsedSource.projectId !== record.projectId ||
          parsedSource.revision !== record.projectRevision
        ) {
          throw new ProjectRepositoryError(
            'invalid_record',
            'The export source does not match the requested project revision.',
          );
        }
        history.add(record);
      },
    );
  }

  private async ensureRevisionBaselines(projects: ProjectBrief[]): Promise<void> {
    if (projects.length === 0) {
      return;
    }

    await this.transact(
      'readwrite',
      async (history) => {
        for (const project of projects) {
          const id = projectRevisionHistoryId(project.id, project.revision);
          const existing = await requestResult<unknown | undefined>(history.get(id));
          if (existing === undefined) {
            history.put(createProjectRevisionBaselineEntry(project));
          } else {
            const parsed = parseStoredHistoryRecord(existing);
            if (
              parsed.kind !== 'revision' ||
              parsed.projectId !== project.id ||
              parsed.revision !== project.revision ||
              !projectsAreEqual(parsed.snapshot, project)
            ) {
              throw new ProjectRepositoryError(
                'invalid_record',
                'The baseline history entry does not match the stored project revision.',
              );
            }
          }
        }
      },
      PROJECT_HISTORY_OBJECT_STORE,
    );
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (!this.factory) {
      return Promise.reject(
        new ProjectRepositoryError(
          'storage_unavailable',
          'Browser storage is unavailable. Your project has not been saved; check that IndexedDB is enabled for this site.',
        ),
      );
    }

    if (this.databasePromise) {
      return this.databasePromise;
    }

    const openPromise = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      let request: IDBOpenDBRequest;

      try {
        request = this.factory!.open(this.databaseName, PROJECT_DATABASE_VERSION);
      } catch (error) {
        reject(
          new ProjectRepositoryError(
            'operation_failed',
            'PromptPlanner could not open its local project database.',
            { cause: error },
          ),
        );
        return;
      }

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains(PROJECT_OBJECT_STORE)) {
          database.createObjectStore(PROJECT_OBJECT_STORE, { keyPath: 'id' });
        }

        if (!database.objectStoreNames.contains(PROJECT_HISTORY_OBJECT_STORE)) {
          const history = database.createObjectStore(PROJECT_HISTORY_OBJECT_STORE, {
            keyPath: 'id',
          });
          history.createIndex(PROJECT_HISTORY_PROJECT_INDEX, 'projectId', { unique: false });
        } else {
          const history = request.transaction?.objectStore(PROJECT_HISTORY_OBJECT_STORE);
          if (history && !history.indexNames.contains(PROJECT_HISTORY_PROJECT_INDEX)) {
            history.createIndex(PROJECT_HISTORY_PROJECT_INDEX, 'projectId', { unique: false });
          }
        }
      };

      request.onerror = () => {
        settled = true;
        reject(
          new ProjectRepositoryError(
            'operation_failed',
            'PromptPlanner could not open its local project database.',
            { cause: request.error },
          ),
        );
      };

      request.onblocked = () => {
        settled = true;
        reject(
          new ProjectRepositoryError(
            'operation_failed',
            'The project database is blocked by another open tab. Close other PromptPlanner tabs and retry.',
          ),
        );
      };

      request.onsuccess = () => {
        const database = request.result;

        if (settled) {
          database.close();
          return;
        }

        settled = true;
        database.onversionchange = () => {
          database.close();
          if (this.databasePromise === openPromise) {
            this.databasePromise = null;
          }
        };
        resolve(database);
      };
    });

    this.databasePromise = openPromise;
    void openPromise.catch(() => {
      if (this.databasePromise === openPromise) {
        this.databasePromise = null;
      }
    });

    return openPromise;
  }

  private async transact<T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => Promise<T>,
    objectStoreName = PROJECT_OBJECT_STORE,
  ): Promise<T> {
    return this.transactStores(mode, [objectStoreName], (transaction) =>
      operation(transaction.objectStore(objectStoreName)),
    );
  }

  private async transactStores<T>(
    mode: IDBTransactionMode,
    objectStoreNames: string[],
    operation: (transaction: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    let transaction: IDBTransaction | undefined;
    let completed: Promise<void> | undefined;

    try {
      const database = await this.openDatabase();
      transaction = database.transaction(objectStoreNames, mode);
      completed = transactionComplete(transaction);
      const result = await operation(transaction);
      await completed;
      return result;
    } catch (error) {
      if (transaction) {
        try {
          transaction.abort();
        } catch {
          // The transaction may already have completed or aborted.
        }
      }

      if (completed) {
        await completed.catch(() => undefined);
      }

      if (error instanceof ProjectRepositoryError) {
        throw error;
      }

      throw new ProjectRepositoryError(
        'operation_failed',
        'The local project operation failed. Your previous saved data was not intentionally replaced.',
        { cause: error },
      );
    }
  }
}

export function createIndexedDbProjectRepository(
  options?: IndexedDbProjectRepositoryOptions,
): ProjectRepository {
  return new IndexedDbProjectRepository(options);
}
