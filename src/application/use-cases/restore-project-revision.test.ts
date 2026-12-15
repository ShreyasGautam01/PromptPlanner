import { describe, expect, it } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
import { createProjectRevisionHistoryEntry } from '../../domain/project/project-history';
import { parseProjectBrief } from '../../domain/project/project.schema';
import { createProjectCopyFromRevision } from './restore-project-revision';

const sourceTimestamp = '2026-12-15T10:00:00.000Z';
const restoredTimestamp = '2026-12-16T10:00:00.000Z';

function makeRevision() {
  const base = createProject(
    {
      id: 'source-project',
      title: 'Source study planner',
      originalRequest: 'Build a local-first study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: sourceTimestamp },
  );

  const source = parseProjectBrief({
    ...base,
    archivedAt: '2026-12-15T10:05:00.000Z',
    revision: 4,
    sections: [
      {
        id: 'section-study',
        key: 'study-plan',
        title: 'Study plan',
        description: 'Plan the weekly study schedule.',
        content: 'Keep the data on this device.',
        status: 'complete',
        agentExportTarget: 'none',
        order: 0,
      },
    ],
    requirements: [
      {
        id: 'requirement-offline',
        text: 'Study data must remain local.',
        provenance: 'user',
        status: 'accepted',
        sectionId: 'section-study',
        referenceIds: [],
        createdAt: sourceTimestamp,
        updatedAt: sourceTimestamp,
      },
    ],
    exportHistory: [
      {
        id: 'legacy-export-1',
        format: 'prompt_markdown',
        generatedAt: sourceTimestamp,
        projectRevision: 4,
      },
    ],
  });

  return { source, entry: createProjectRevisionHistoryEntry(null, source) };
}

describe('createProjectCopyFromRevision', () => {
  it('creates a new active project copy and preserves the historical content', () => {
    const { source, entry } = makeRevision();

    const copy = createProjectCopyFromRevision(entry, {
      newProjectId: 'restored-copy-project',
      restoredAt: restoredTimestamp,
    });

    expect(copy).toMatchObject({
      id: 'restored-copy-project',
      title: 'Source study planner (revision 4 copy)',
      originalRequest: source.originalRequest,
      workflowMode: source.workflowMode,
      taskCategory: source.taskCategory,
      revision: 1,
      createdAt: restoredTimestamp,
      updatedAt: restoredTimestamp,
      archivedAt: undefined,
      sections: source.sections,
      requirements: source.requirements,
      questions: source.questions,
      decisions: source.decisions,
      consistencyFindings: source.consistencyFindings,
      assumptions: source.assumptions,
      references: source.references,
      exportHistory: [],
    });
    expect(source.id).toBe('source-project');
    expect(source.title).toBe('Source study planner');
    expect(source.revision).toBe(4);
    expect(source.archivedAt).toBe('2026-12-15T10:05:00.000Z');
    expect(source.exportHistory).toHaveLength(1);
  });

  it('preserves internal entity IDs and relationships in the independent copy', () => {
    const { source, entry } = makeRevision();

    const copy = createProjectCopyFromRevision(entry, {
      newProjectId: 'restored-copy-project',
      restoredAt: restoredTimestamp,
    });

    expect(copy.sections.map((item) => item.id)).toEqual(source.sections.map((item) => item.id));
    expect(copy.requirements.map((item) => item.id)).toEqual(
      source.requirements.map((item) => item.id),
    );
    expect(copy.requirements[0]?.sectionId).toBe('section-study');
  });

  it('rejects invalid timestamps, IDs, and reuse of the source project ID', () => {
    const { entry } = makeRevision();

    expect(() =>
      createProjectCopyFromRevision(entry, {
        newProjectId: 'restored-copy-project',
        restoredAt: 'not-a-date',
      }),
    ).toThrow(/valid ISO date-time/i);

    expect(() =>
      createProjectCopyFromRevision(entry, {
        newProjectId: '',
        restoredAt: restoredTimestamp,
      }),
    ).toThrow(/new project ID/i);

    expect(() =>
      createProjectCopyFromRevision(entry, {
        newProjectId: 'source-project',
        restoredAt: restoredTimestamp,
      }),
    ).toThrow(/different project ID/i);
  });

  it('rejects invalid or mismatched history snapshots', () => {
    const { entry } = makeRevision();

    expect(() =>
      createProjectCopyFromRevision(
        { ...entry, projectId: 'different-project' },
        { newProjectId: 'restored-copy-project', restoredAt: restoredTimestamp },
      ),
    ).toThrow();
  });

  it('keeps the restored title within the project title limit', () => {
    const { source } = makeRevision();
    const longTitle = parseProjectBrief({
      ...source,
      title: 'A'.repeat(160),
    });
    const entry = createProjectRevisionHistoryEntry(null, longTitle);

    const copy = createProjectCopyFromRevision(entry, {
      newProjectId: 'restored-copy-project',
      restoredAt: restoredTimestamp,
    });

    expect(copy.title).toHaveLength(160);
    expect(copy.title.endsWith('(revision 4 copy)')).toBe(true);
  });
});
