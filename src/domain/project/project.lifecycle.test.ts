import { describe, expect, it } from 'vitest';
import { DomainCommandError, type DomainCommandContext } from './project.commands';
import { archiveProject, createProject, renameProject, restoreProject } from './project.lifecycle';
import type { ProjectBrief } from './project.schema';

const createdAt = '2026-12-05T12:00:00.000Z';
const nextTime = '2026-12-05T12:01:00.000Z';
const laterTime = '2026-12-05T12:02:00.000Z';

const userContext: DomainCommandContext = { actor: 'user', now: createdAt };

function makeProject(): ProjectBrief {
  return createProject(
    {
      id: 'project-1',
      originalRequest: '  Build a habit tracker.\nWith reminders.  ',
      workflowMode: 'deep_planning',
    },
    userContext,
  );
}

describe('createProject', () => {
  it('creates a valid empty project and preserves the request exactly', () => {
    const project = makeProject();

    expect(project.originalRequest).toBe('  Build a habit tracker.\nWith reminders.  ');
    expect(project.title).toBe('Build a habit tracker.');
    expect(project.workflowMode).toBe('deep_planning');
    expect(project.taskCategory).toBe('general');
    expect(project.createdAt).toBe(createdAt);
    expect(project.updatedAt).toBe(createdAt);
    expect(project.revision).toBe(1);
    expect(project.sections).toEqual([]);
  });

  it('rejects creation by a non-user actor', () => {
    expect(() =>
      createProject(
        {
          id: 'project-1',
          originalRequest: 'Build a habit tracker.',
          workflowMode: 'quick_refinement',
        },
        { actor: 'ai', now: createdAt },
      ),
    ).toThrow(DomainCommandError);
  });

  it('rejects a blank request', () => {
    expect(() =>
      createProject(
        { id: 'project-1', originalRequest: '  ', workflowMode: 'quick_refinement' },
        userContext,
      ),
    ).toThrow();
  });
});

describe('project lifecycle commands', () => {
  it('renames a project without changing its ID or original request', () => {
    const original = makeProject();
    const renamed = renameProject(original, '  Habit tracker  ', {
      actor: 'user',
      now: nextTime,
    });

    expect(renamed.title).toBe('Habit tracker');
    expect(renamed.id).toBe(original.id);
    expect(renamed.originalRequest).toBe(original.originalRequest);
    expect(renamed.revision).toBe(original.revision + 1);
    expect(original.title).toBe('Build a habit tracker.');
  });

  it('does not create a revision when the normalized title is unchanged', () => {
    const original = makeProject();

    const unchanged = renameProject(original, ' Build a habit tracker. ', {
      actor: 'user',
      now: nextTime,
    });

    expect(unchanged).toEqual(original);
    expect(unchanged.revision).toBe(original.revision);
  });

  it('archives and restores a project through explicit user commands', () => {
    const original = makeProject();
    const archived = archiveProject(original, { actor: 'user', now: nextTime });
    const restored = restoreProject(archived, { actor: 'user', now: laterTime });

    expect(archived.archivedAt).toBe(nextTime);
    expect(archived.revision).toBe(2);
    expect(restored.archivedAt).toBeUndefined();
    expect(restored.revision).toBe(3);
    expect(original.archivedAt).toBeUndefined();
  });

  it('rejects archiving an archived project and restoring an active project', () => {
    const original = makeProject();
    const archived = archiveProject(original, { actor: 'user', now: nextTime });

    expect(() => archiveProject(archived, { actor: 'user', now: laterTime })).toThrow(
      DomainCommandError,
    );
    expect(() => restoreProject(original, { actor: 'user', now: nextTime })).toThrow(
      DomainCommandError,
    );
  });

  it('rejects timestamps that move a project backwards', () => {
    expect(() =>
      renameProject(makeProject(), 'New title', { actor: 'user', now: '2026-12-05T11:59:00.000Z' }),
    ).toThrow(DomainCommandError);
  });
});
