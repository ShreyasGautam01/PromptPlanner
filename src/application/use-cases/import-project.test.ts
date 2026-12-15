import { describe, expect, it } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
import { createImportedProject, MAX_PROJECT_BACKUP_BYTES } from './import-project';

const timestamp = '2026-12-15T00:00:00.000Z';

function sourceProject() {
  return createProject(
    {
      id: 'original-project',
      originalRequest: 'Build a study planner.\nKeep it local-first.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
      title: 'Study planner',
    },
    { actor: 'user', now: '2026-12-10T00:00:00.000Z' },
  );
}

describe('createImportedProject', () => {
  it('creates a new active project without changing source content', () => {
    const source = sourceProject();
    const imported = createImportedProject(source, {
      newProjectId: 'new-project',
      importedAt: timestamp,
    });

    expect(imported).toMatchObject({
      id: 'new-project',
      title: 'Study planner (imported)',
      originalRequest: source.originalRequest,
      workflowMode: source.workflowMode,
      taskCategory: source.taskCategory,
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      sections: source.sections,
      requirements: source.requirements,
      archivedAt: undefined,
      exportHistory: [],
    });
    expect(source.id).toBe('original-project');
    expect(source.title).toBe('Study planner');
  });

  it('preserves internal entity IDs and cross-references', () => {
    const source = sourceProject();
    const imported = createImportedProject(source, {
      newProjectId: 'new-project',
      importedAt: timestamp,
    });

    expect(imported.requirements.map((item) => item.id)).toEqual(
      source.requirements.map((item) => item.id),
    );
  });

  it('migrates a supported older project schema before importing', () => {
    const source = sourceProject();
    const legacy = {
      ...source,
      schemaVersion: 3,
      sections: source.sections.map((section) => {
        const legacySection = { ...section };
        delete (legacySection as Partial<typeof section>).agentExportTarget;
        return legacySection;
      }),
    };

    const imported = createImportedProject(legacy, {
      newProjectId: 'new-project',
      importedAt: timestamp,
    });

    expect(imported.schemaVersion).toBe(4);
  });

  it('rejects malformed projects and unsupported future versions', () => {
    expect(() =>
      createImportedProject(
        { schemaVersion: 99 },
        {
          newProjectId: 'new-project',
          importedAt: timestamp,
        },
      ),
    ).toThrow(/newer than the supported version/i);

    expect(() =>
      createImportedProject(
        { schemaVersion: 4, id: 'incomplete' },
        {
          newProjectId: 'new-project',
          importedAt: timestamp,
        },
      ),
    ).toThrow();
  });

  it('rejects invalid import metadata', () => {
    expect(() =>
      createImportedProject(sourceProject(), {
        newProjectId: '',
        importedAt: timestamp,
      }),
    ).toThrow(/project id/i);

    expect(() =>
      createImportedProject(sourceProject(), {
        newProjectId: 'new-project',
        importedAt: 'not-a-date',
      }),
    ).toThrow(/ISO date-time/i);
  });

  it('defines a bounded backup file size', () => {
    expect(MAX_PROJECT_BACKUP_BYTES).toBe(2 * 1024 * 1024);
  });
});
