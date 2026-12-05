import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
import {
  PROJECT_SCHEMA_VERSION,
  type ProjectBrief,
} from '../../domain/project/project.schema';
import { ProjectRepositoryError } from '../../application/ports/project.repository';
import {
  IndexedDbProjectRepository,
  PROJECT_DATABASE_VERSION,
  PROJECT_OBJECT_STORE,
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
    const renamed = { ...project, title: 'Knowledge base' };

    await repository.save(project);
    await repository.save(renamed);

    await expect(repository.list()).resolves.toHaveLength(1);
    await expect(repository.get(project.id)).resolves.toMatchObject({
      id: project.id,
      title: 'Knowledge base',
    });
  });

  it('deletes only the requested project', async () => {
    const repository = makeRepository(new IDBFactory(), 'delete');

    await repository.save(makeProject('project-1'));
    await repository.save(makeProject('project-2'));
    await repository.delete('project-1');

    await expect(repository.list()).resolves.toMatchObject([{ id: 'project-2' }]);
    await expect(repository.get('project-1')).resolves.toBeNull();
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
