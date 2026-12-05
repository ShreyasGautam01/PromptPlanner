import { describe, expect, it } from 'vitest';
import { addAiAnalysisProposals } from './project.commands';
import { createProject } from './project.lifecycle';
import type { ProjectBrief } from './project.schema';

const timestamp = '2026-12-06T10:00:00.000Z';

function makeProject(): ProjectBrief {
  return createProject(
    {
      id: 'intent-analysis-project',
      originalRequest: 'Build a local-first study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );
}

describe('addAiAnalysisProposals', () => {
  it('adds requirements and assumptions in one revision without accepting them', () => {
    const project = makeProject();

    const next = addAiAnalysisProposals(
      project,
      {
        requirements: [
          {
            id: 'ai-requirement-1',
            text: 'Users can create and organize study plans.',
            rationale: 'This follows from the requested study-planning workflow.',
          },
        ],
        assumptions: [
          {
            id: 'ai-assumption-1',
            statement: 'The first release is intended for one person per browser profile.',
            rationale: 'The request does not mention shared access.',
          },
        ],
      },
      { actor: 'ai', now: '2026-12-06T10:01:00.000Z' },
    );

    expect(next.revision).toBe(project.revision + 1);
    expect(next.originalRequest).toBe(project.originalRequest);
    expect(next.requirements).toEqual([
      expect.objectContaining({
        id: 'ai-requirement-1',
        provenance: 'ai_proposed',
        status: 'proposed',
      }),
    ]);
    expect(next.assumptions).toEqual([
      expect.objectContaining({
        id: 'ai-assumption-1',
        provenance: 'ai_proposed',
        status: 'unconfirmed',
      }),
    ]);
    expect(project.requirements).toEqual([]);
    expect(project.assumptions).toEqual([]);
  });

  it('rejects the user actor so AI proposals cannot bypass the review boundary', () => {
    expect(() =>
      addAiAnalysisProposals(
        makeProject(),
        {
          requirements: [{ id: 'ai-requirement-1', text: 'A proposed requirement.' }],
          assumptions: [],
        },
        { actor: 'user', now: '2026-12-06T10:01:00.000Z' },
      ),
    ).toThrowError(/requires actor "ai"/);
  });

  it('rejects an empty batch rather than creating a meaningless revision', () => {
    const project = makeProject();

    expect(() =>
      addAiAnalysisProposals(
        project,
        { requirements: [], assumptions: [] },
        { actor: 'ai', now: '2026-12-06T10:01:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
  });

  it('rejects duplicate IDs across proposed requirements and assumptions', () => {
    expect(() =>
      addAiAnalysisProposals(
        makeProject(),
        {
          requirements: [{ id: 'duplicate-id', text: 'A proposed requirement.' }],
          assumptions: [{ id: 'duplicate-id', statement: 'A possible assumption.' }],
        },
        { actor: 'ai', now: '2026-12-06T10:01:00.000Z' },
      ),
    ).toThrow();
  });
});
