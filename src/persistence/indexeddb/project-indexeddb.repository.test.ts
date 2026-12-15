import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createProject, renameProject } from '../../domain/project/project.lifecycle';
import { PROJECT_SCHEMA_VERSION, type ProjectBrief } from '../../domain/project/project.schema';
import { ProjectRepositoryError } from '../../application/ports/project.repository';
import {
  IndexedDbProjectRepository,
  PROJECT_DATABASE_VERSION,
  PROJECT_OBJECT_STORE,
  PROJECT_HISTORY_OBJECT_STORE,
  PROJECT_HISTORY_PROJECT_INDEX,
} from './project-indexeddb.repository';

const timestamp = '2026-12-05T12:00:00.000Z';

function makeProject(id = 'project-1'): ProjectBrief {
  return createProject(
    {
      id,
      originalRequest: '  Build a personal knowledge base.\nKeep it local.  ',
      workflowMode: 'deep_planning',
    },
    { actor: 'user', now: timestamp },
  );
}

function makeRepository(factory: IDBFactory, databaseName: string) {
  return new IndexedDbProjectRepository({ factory, databaseName });
}

function openRawDatabase(factory: IDBFactory, databaseName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(databaseName, PROJECT_DATABASE_VERSION);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(PROJECT_OBJECT_STORE, { keyPath: 'id' });
      const history = request.result.createObjectStore(PROJECT_HISTORY_OBJECT_STORE, { keyPath: 'id' });
      history.createIndex(PROJECT_HISTORY_PROJECT_INDEX, 'projectId', { unique: false });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function seedRecord(
  factory: IDBFactory,
  databaseName: string,
  record: Record<string, unknown>,
): Promise<void> {
  const database = await openRawDatabase(factory, databaseName);

  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(PROJECT_OBJECT_STORE, 'readwrite');
    transaction.objectStore(PROJECT_OBJECT_STORE).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });

  database.close();
}

describe('IndexedDbProjectRepository', () => {
  it('saves, lists, and reloads a project through a new repository instance', async () => {
    const factory = new IDBFactory();
    const databaseName = 'save-reload';
    const project = makeProject();
    const firstRepository = makeRepository(factory, databaseName);

    await firstRepository.save(project);

    const afterReload = makeRepository(factory, databaseName);
    await expect(afterReload.get(project.id)).resolves.toEqual(project);
    await expect(afterReload.list()).resolves.toEqual([project]);
  });

  it('updates a project by stable ID instead of creating a duplicate', async () => {
    const repository = makeRepository(new IDBFactory(), 'upsert');
    const project = makeProject();
    const renamed = renameProject(
      project,
      'Knowledge base',
      { actor: 'user', now: '2026-12-05T12:01:00.000Z' },
    );

    await repository.save(project);
    await repository.save(renamed);

    await expect(repository.list()).resolves.toHaveLength(1);
    await expect(repository.get(project.id)).resolves.toMatchObject({
      id: project.id,
      title: 'Knowledge base',
    });
  });

  it('records an immutable snapshot for each saved project revision', async () => {
    const repository = makeRepository(new IDBFactory(), 'revision-history');
    const project = makeProject();
    const renamed = renameProject(
      project,
      'Knowledge base',
      { actor: 'user', now: '2026-12-05T12:01:00.000Z' },
    );

    await repository.save(project);
    await repository.save(renamed);

    const history = await repository.listHistory(project.id);
    const revisions = history.filter((item) => item.kind === 'revision');

    expect(revisions.map((item) => item.revision)).toEqual([2, 1]);
    expect(revisions[0]).toMatchObject({
      kind: 'revision',
      title: 'Knowledge base',
      summary: 'Updated project title',
      changedFields: ['title'],
      snapshot: renamed,
    });
    expect(revisions[1]).toMatchObject({
      kind: 'revision',
      revision: 1,
      summary: 'Initial project snapshot',
      snapshot: project,
    });
  });

  it('rejects content changes that do not advance the project revision', async () => {
    const repository = makeRepository(new IDBFactory(), 'same-revision');
    const project = makeProject();
    await repository.save(project);

    await expect(
      repository.save({ ...project, title: 'Changed without a revision' }),
    ).rejects.toMatchObject({ code: 'stale_revision' });

    await expect(repository.get(project.id)).resolves.toEqual(project);
    await expect(repository.listHistory(project.id)).resolves.toHaveLength(1);
  });

  it('records a compiled output against its source revision without changing the project revision', async () => {
    const repository = makeRepository(new IDBFactory(), 'export-history');
    const project = makeProject();
    await repository.save(project);

    await repository.recordExport({
      id: 'export:prompt-markdown-1',
      projectId: project.id,
      kind: 'export',
      format: 'prompt_markdown',
      generatedAt: '2026-12-05T12:02:00.000Z',
      projectRevision: project.revision,
      fileName: 'knowledge-base.md',
    });

    const history = await repository.listHistory(project.id);
    expect(history[0]).toMatchObject({
      kind: 'export',
      format: 'prompt_markdown',
      projectRevision: 1,
      fileName: 'knowledge-base.md',
    });
    await expect(repository.get(project.id)).resolves.toMatchObject({ revision: 1 });
  });

  it('rejects export history for an unknown source revision', async () => {
    const repository = makeRepository(new IDBFactory(), 'unknown-export-revision');
    const project = makeProject();
    await repository.save(project);

    await expect(
      repository.recordExport({
        id: 'export:unknown-revision',
        projectId: project.id,
        kind: 'export',
        format: 'project_package',
        generatedAt: '2026-12-05T12:02:00.000Z',
        projectRevision: 2,
      }),
    ).rejects.toMatchObject({ code: 'invalid_record' });
  });

  it('deletes only the requested project', async () => {
    const repository = makeRepository(new IDBFactory(), 'delete');

    await repository.save(makeProject('project-1'));
    await repository.save(makeProject('project-2'));
    await repository.delete('project-1');

    await expect(repository.list()).resolves.toMatchObject([{ id: 'project-2' }]);
    await expect(repository.get('project-1')).resolves.toBeNull();
    await expect(repository.listHistory('project-1')).resolves.toEqual([]);
    await expect(repository.listHistory('project-2')).resolves.toHaveLength(1);
  });

  it('upgrades an existing database from version 1 and seeds a baseline history snapshot', async () => {
    const factory = new IDBFactory();
    const databaseName = 'database-version-migration';
    const initial = makeProject();
    const project = renameProject(
      initial,
      'Legacy knowledge base',
      { actor: 'user', now: '2026-12-05T12:01:00.000Z' },
    );

    const legacyDatabase = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(PROJECT_OBJECT_STORE, { keyPath: 'id' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });

    await new Promise<void>((resolve, reject) => {
      const transaction = legacyDatabase.transaction(PROJECT_OBJECT_STORE, 'readwrite');
      transaction.objectStore(PROJECT_OBJECT_STORE).put(project);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
    legacyDatabase.close();

    const repository = makeRepository(factory, databaseName);
    await expect(repository.get(project.id)).resolves.toEqual(project);

    const history = await repository.listHistory(project.id);
    expect(history).toMatchObject([
      expect.objectContaining({
        kind: 'revision',
        revision: 2,
        summary: 'Baseline snapshot — earlier revisions unavailable',
      }),
    ]);

    const upgradedDatabase = await openRawDatabase(factory, databaseName);
    expect(upgradedDatabase.version).toBe(PROJECT_DATABASE_VERSION);
    expect(upgradedDatabase.objectStoreNames.contains(PROJECT_HISTORY_OBJECT_STORE)).toBe(true);
    upgradedDatabase.close();
  });

  it('migrates version-1 records, validates them, and writes the migrated form back', async () => {
    const factory = new IDBFactory();
    const databaseName = 'schema-migration';
    const project = makeProject();
    const legacyRecord = {
      ...project,
      schemaVersion: 1,
    };

    await seedRecord(factory, databaseName, legacyRecord);

    const repository = makeRepository(factory, databaseName);
    const migrated = await repository.get(project.id);

    expect(migrated?.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(migrated?.originalRequest).toBe(project.originalRequest);

    const database = await openRawDatabase(factory, databaseName);
    const persisted = await new Promise<unknown>((resolve, reject) => {
      const request = database
        .transaction(PROJECT_OBJECT_STORE, 'readonly')
        .objectStore(PROJECT_OBJECT_STORE)
        .get(project.id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();

    expect(persisted).toMatchObject({ schemaVersion: PROJECT_SCHEMA_VERSION });
    await expect(repository.listHistory(project.id)).resolves.toMatchObject([
      expect.objectContaining({
        kind: 'revision',
        revision: project.revision,
        summary: 'Baseline snapshot — earlier revisions unavailable',
      }),
    ]);
  });

  it('rejects a corrupt stored record instead of silently skipping it', async () => {
    const factory = new IDBFactory();
    const databaseName = 'corrupt-record';

    await seedRecord(factory, databaseName, {
      id: 'corrupt-project',
      schemaVersion: PROJECT_SCHEMA_VERSION,
      title: '',
    });

    const repository = makeRepository(factory, databaseName);

    await expect(repository.list()).rejects.toMatchObject({
      name: 'ProjectRepositoryError',
      code: 'invalid_record',
    });
  });

  it('reports unavailable browser storage without pretending that a save succeeded', async () => {
    const repository = new IndexedDbProjectRepository({ factory: null });

    await expect(repository.save(makeProject())).rejects.toBeInstanceOf(ProjectRepositoryError);
    await expect(repository.list()).rejects.toMatchObject({
      code: 'storage_unavailable',
    });
  });

  it('rejects a project that does not match the current schema before writing', async () => {
    const repository = makeRepository(new IDBFactory(), 'invalid-save');
    const invalid = { ...makeProject(), title: '   ' } as ProjectBrief;

    await expect(repository.save(invalid)).rejects.toMatchObject({
      code: 'invalid_record',
    });
    await expect(repository.list()).resolves.toEqual([]);
  });
});
