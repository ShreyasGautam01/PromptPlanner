import { describe, expect, it } from 'vitest';
import { createProject } from './project.lifecycle';
import { parseProjectBrief, type ProjectBrief } from './project.schema';
import { createProjectRevisionHistoryEntry } from './project-history';
import {
  compareProjectRevisionEntries,
  ProjectRevisionComparisonError,
} from './project-history-comparison';

const firstTimestamp = '2026-12-16T08:00:00.000Z';
const secondTimestamp = '2026-12-16T08:10:00.000Z';

function makeProject(): ProjectBrief {
  const project = createProject(
    {
      id: 'revision-comparison-project',
      title: 'Study planner',
      originalRequest: 'Build a local study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: firstTimestamp },
  );

  return parseProjectBrief({
    ...project,
    sections: [
      {
        id: 'section-overview',
        key: 'overview',
        title: 'Overview',
        content: 'Initial overview.',
        status: 'complete',
        agentExportTarget: 'none',
        order: 0,
      },
      {
        id: 'section-legacy',
        key: 'legacy-notes',
        title: 'Legacy notes',
        content: 'This section will be removed.',
        status: 'complete',
        agentExportTarget: 'none',
        order: 1,
      },
    ],
    requirements: [
      {
        id: 'requirement-offline',
        text: 'The planner must work offline.',
        provenance: 'user',
        status: 'accepted',
        sectionId: 'section-overview',
        referenceIds: [],
        createdAt: firstTimestamp,
        updatedAt: firstTimestamp,
      },
    ],
  });
}

function makeUpdatedProject(project: ProjectBrief): ProjectBrief {
  return parseProjectBrief({
    ...project,
    title: 'Offline study planner',
    summary: 'A revision-aware local-first study planner.',
    revision: project.revision + 1,
    updatedAt: secondTimestamp,
    sections: [
      {
        ...project.sections[0],
        content: 'Updated overview with offline-first behavior.',
      },
    ],
    requirements: [
      {
        ...project.requirements[0],
        text: 'The planner must work offline and preserve local study data.',
        updatedAt: secondTimestamp,
      },
      {
        id: 'requirement-export',
        text: 'The planner must export a portable project backup.',
        provenance: 'user',
        status: 'accepted',
        sectionId: 'section-overview',
        referenceIds: [],
        createdAt: secondTimestamp,
        updatedAt: secondTimestamp,
      },
    ],
  });
}

describe('compareProjectRevisionEntries', () => {
  it('reports project-field changes and added, removed, and updated records', () => {
    const before = makeProject();
    const after = makeUpdatedProject(before);
    const from = createProjectRevisionHistoryEntry(null, before);
    const to = createProjectRevisionHistoryEntry(before, after);

    const comparison = compareProjectRevisionEntries(from, to);

    expect(comparison).toMatchObject({
      projectId: before.id,
      fromRevision: 1,
      toRevision: 2,
      counts: { added: 1, removed: 1, updated: 2 },
      hasChanges: true,
    });
    expect(comparison.projectChanges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'title',
          before: 'Study planner',
          after: 'Offline study planner',
        }),
        expect.objectContaining({ field: 'summary' }),
      ]),
    );
    expect(comparison.entityChanges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          collection: 'sections',
          entityId: 'section-legacy',
          changeType: 'removed',
        }),
        expect.objectContaining({
          collection: 'sections',
          entityId: 'section-overview',
          changeType: 'updated',
          changedFields: ['Content'],
        }),
        expect.objectContaining({
          collection: 'requirements',
          entityId: 'requirement-offline',
          changeType: 'updated',
          changedFields: ['Requirement text'],
        }),
        expect.objectContaining({
          collection: 'requirements',
          entityId: 'requirement-export',
          changeType: 'added',
        }),
      ]),
    );
  });

  it(
    'ignores revision counters and automatic timestamps when substantive data is unchanged',
    () => {
    const before = makeProject();
    const after = parseProjectBrief({
      ...before,
      revision: before.revision + 1,
      updatedAt: secondTimestamp,
    });
    const from = createProjectRevisionHistoryEntry(null, before);
    const to = createProjectRevisionHistoryEntry(before, after);

    const comparison = compareProjectRevisionEntries(from, to);

    expect(comparison.hasChanges).toBe(false);
    expect(comparison.projectChanges).toEqual([]);
    expect(comparison.entityChanges).toEqual([]);
    expect(comparison.counts).toEqual({ added: 0, removed: 0, updated: 0 });
  });

  it('rejects snapshots from different projects', () => {
    const first = makeProject();
    const second = createProject(
      {
        id: 'another-project',
        title: 'Another project',
        originalRequest: 'A separate project.',
        workflowMode: 'quick_refinement',
      },
      { actor: 'user', now: firstTimestamp },
    );

    expect(() =>
      compareProjectRevisionEntries(
        createProjectRevisionHistoryEntry(null, first),
        createProjectRevisionHistoryEntry(null, second),
      ),
    ).toThrow(ProjectRevisionComparisonError);
  });

  it('rejects snapshots that are not in chronological revision order', () => {
    const project = makeProject();
    const first = createProjectRevisionHistoryEntry(null, project);
    const secondProject = makeUpdatedProject(project);
    const second = createProjectRevisionHistoryEntry(project, secondProject);

    expect(() => compareProjectRevisionEntries(second, first)).toThrow(
      'The later snapshot must have a higher revision number',
    );
  });
});
