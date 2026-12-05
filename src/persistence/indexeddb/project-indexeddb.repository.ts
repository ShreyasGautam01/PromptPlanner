import { migrateProjectBrief } from '../../domain/project/project.migrations';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';
import {
  ProjectRepositoryError,
  type ProjectRepository,
} from '../../application/ports/project.repository';

export const PROJECT_DATABASE_NAME = 'promptplanner';
export const PROJECT_DATABASE_VERSION = 1;
export const PROJECT_OBJECT_STORE = 'projects';

export interface IndexedDbProjectRepositoryOptions {
  /** Injectable so tests can use an isolated IndexedDB implementation. */
  factory?: IDBFactory | null;
  databaseName?: string;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('The IndexedDB request failed.'));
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

/**
 * Browser IndexedDB adapter for the ProjectRepository port.
 *
 * Every value entering or leaving storage is validated. Version migrations
 * are written back transactionally; invalid records are never silently
 * skipped or deleted.
 */
export class IndexedDbProjectRepository implements ProjectRepository {
  private readonly factory: IDBFactory | null;
  private readonly databaseName: string;
  private databasePromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbProjectRepositoryOptions = {}) {
    this.factory =
      options.factory === undefined
        ? (globalThis.indexedDB ?? null)
        : options.factory;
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

    await this.transact('readwrite', (store) => requestResult(store.put(project)));
  }

  async delete(projectId: string): Promise<void> {
    await this.transact('readwrite', (store) => requestResult(store.delete(projectId)));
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

    let openPromise: Promise<IDBDatabase>;
    openPromise = new Promise((resolve, reject) => {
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
  ): Promise<T> {
    let transaction: IDBTransaction | undefined;
    let completed: Promise<void> | undefined;

    try {
      const database = await this.openDatabase();
      transaction = database.transaction(PROJECT_OBJECT_STORE, mode);
      completed = transactionComplete(transaction);
      const result = await operation(transaction.objectStore(PROJECT_OBJECT_STORE));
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
