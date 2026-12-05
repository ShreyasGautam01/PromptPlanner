import { describe, expect, it } from 'vitest';
import { createProject } from './project.lifecycle';
import {
  addAiGapAnalysisQuestions,
  addUserRequirement,
  deferQuestion,
  skipQuestion,
} from './project.commands';
import type { ProjectBrief } from './project.schema';

const createdAt = '2026-01-01T10:00:00.000Z';
const requirementId = 'question-command-requirement';

function makeProject(): ProjectBrief {
  const project = createProject(
    {
      id: 'question-command-project',
      originalRequest: 'Build an offline study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: createdAt },
  );

  return addUserRequirement(
    project,
    {
      id: requirementId,
      text: 'Users can create study plans.',
    },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );
}

function questionInput(id: string, prompt: string) {
  return {
    id,
    prompt,
    whyItMatters: 'The answer changes the implementation approach.',
    responseType: 'single_choice' as const,
    priority: { impact: 4, uncertainty: 3, dependency: 5 },
    options: [
      {
        id: `${id}-option-a`,
        label: 'Option A',
        tradeoffs: ['A meaningful benefit and cost.'],
      },
      {
        id: `${id}-option-b`,
        label: 'Option B',
        tradeoffs: ['A different benefit and cost.'],
      },
    ],
    recommendedOptionId: `${id}-option-a`,
    relatedRequirementIds: [requirementId],
  };
}

describe('addAiGapAnalysisQuestions', () => {
  it('adds a bounded question batch as open questions in one immutable revision', () => {
    const project = makeProject();
    const next = addAiGapAnalysisQuestions(
      project,
      {
        questions: [
          questionInput('gap-question-1', 'Which storage strategy should the planner use?'),
          questionInput('gap-question-2', 'Which synchronization behavior is required?'),
        ],
      },
      { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
    );

    expect(next.revision).toBe(project.revision + 1);
    expect(next.originalRequest).toBe(project.originalRequest);
    expect(next.questions).toEqual([
      expect.objectContaining({
        id: 'gap-question-1',
        prompt: 'Which storage strategy should the planner use?',
        status: 'open',
        responseType: 'single_choice',
        priority: { impact: 4, uncertainty: 3, dependency: 5 },
        recommendedOptionId: 'gap-question-1-option-a',
        relatedRequirementIds: [requirementId],
        createdAt: '2026-01-01T10:02:00.000Z',
      }),
      expect.objectContaining({
        id: 'gap-question-2',
        status: 'open',
      }),
    ]);
    expect(project.questions).toEqual([]);
    expect(project.revision).toBe(2);
  });

  it('rejects any actor other than the AI generation boundary', () => {
    expect(() =>
      addAiGapAnalysisQuestions(
        makeProject(),
        { questions: [questionInput('gap-question-1', 'Which storage strategy should be used?')] },
        { actor: 'user', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrowError(/requires actor "ai"/);
  });

  it('rejects an empty batch and a batch larger than the configured limit', () => {
    const project = makeProject();

    expect(() =>
      addAiGapAnalysisQuestions(
        project,
        { questions: [] },
        { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));

    expect(() =>
      addAiGapAnalysisQuestions(
        project,
        {
          questions: Array.from({ length: 9 }, (_, index) =>
            questionInput(`gap-question-${index}`, `Which separate decision ${index} is required?`),
          ),
        },
        { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
  });

  it('rejects duplicates against saved questions and within the same batch', () => {
    const project = addAiGapAnalysisQuestions(
      makeProject(),
      {
        questions: [
          questionInput(
            'existing-gap-question',
            'Which authentication method should users choose?',
          ),
        ],
      },
      { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
    );

    expect(() =>
      addAiGapAnalysisQuestions(
        project,
        {
          questions: [
            questionInput(
              'duplicate-saved-question',
              'Which authentication method should users choose',
            ),
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));

    expect(() =>
      addAiGapAnalysisQuestions(
        makeProject(),
        {
          questions: [
            questionInput('batch-question-a', 'Which authentication method should users choose?'),
            questionInput('batch-question-b', 'Which authentication method should users choose!'),
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
  });

  it('keeps generated questions independently deferrable or skippable', () => {
    const project = addAiGapAnalysisQuestions(
      makeProject(),
      {
        questions: [
          questionInput('deferable-question', 'Which storage strategy should be used?'),
          questionInput('skippable-question', 'Which backup schedule is required?'),
        ],
      },
      { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
    );
    const deferred = deferQuestion(project, 'deferable-question', {
      actor: 'user',
      now: '2026-01-01T10:03:00.000Z',
    });
    const skipped = skipQuestion(deferred, 'skippable-question', {
      actor: 'user',
      now: '2026-01-01T10:04:00.000Z',
    });

    expect(skipped.questions.map((question) => question.status)).toEqual(['deferred', 'skipped']);
    expect(skipped.revision).toBe(project.revision + 2);
  });

  it('rejects invalid requirement links and invalid choice option structures', () => {
    expect(() =>
      addAiGapAnalysisQuestions(
        makeProject(),
        {
          questions: [
            {
              ...questionInput('unknown-link-question', 'Which storage strategy should be used?'),
              relatedRequirementIds: ['missing-requirement'],
            },
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrow();

    expect(() =>
      addAiGapAnalysisQuestions(
        makeProject(),
        {
          questions: [
            {
              ...questionInput('invalid-choice-question', 'Which storage strategy should be used?'),
              options: [questionInput('option-template', 'Unused').options[0]!],
            },
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
      ),
    ).toThrow();
  });
});
