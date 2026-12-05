import { describe, expect, it } from 'vitest';
import type { ModelProvider, ModelRequest, ModelResult } from '../ports/model-provider';
import {
  addAiGapAnalysisQuestions,
  addUserRequirement,
} from '../../domain/project/project.commands';
import { createProject } from '../../domain/project/project.lifecycle';
import type { ProjectBrief } from '../../domain/project/project.schema';
import {
  areDuplicateQuestionPrompts,
  MAX_QUESTIONS_PER_GAP_ANALYSIS,
} from '../../domain/project/project.policy';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import {
  analyzeGaps,
  calculateQuestionPriorityScore,
  GAP_ANALYSIS_OPERATION,
  GAP_ANALYSIS_OPERATION_VERSION,
} from './analyze-gaps';

const timestamp = '2026-01-01T10:00:00.000Z';
const requirementId = 'requirement-study-plan';

function makeProject(): ProjectBrief {
  const project = createProject(
    {
      id: 'gap-analysis-test',
      originalRequest:
        'Build a study planner that works offline and helps organize weekly study sessions.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );

  return addUserRequirement(
    project,
    {
      id: requirementId,
      text: 'Users can create and organize weekly study plans.',
    },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );
}

function makeQuestion(
  prompt: string,
  priority: { impact: number; uncertainty: number; dependency: number },
  overrides: Record<string, unknown> = {},
) {
  return {
    prompt,
    whyItMatters: 'The answer changes how the first version should be designed.',
    responseType: 'single_choice',
    priority,
    options: [
      { label: 'Option A', tradeoffs: ['A clear benefit and a corresponding cost.'] },
      { label: 'Option B', tradeoffs: ['A different benefit and a corresponding cost.'] },
    ],
    relatedRequirementIds: [requirementId],
    ...overrides,
  };
}

describe('analyzeGaps', () => {
  it('sends a scoped, versioned project context and returns questions in deterministic priority order', async () => {
    let observedRequest:
      | {
          operation: string;
          operationVersion: number;
          input: unknown;
          model?: string;
          systemPrompt?: string;
          outputSchema?: Readonly<Record<string, unknown>>;
        }
      | undefined;
    const provider = new FakeModelProvider({
      id: 'fake-gap-provider',
      model: 'fake-model',
      respond: (request) => {
        observedRequest = request;
        return {
          questions: [
            makeQuestion('Which timezone should the study planner use?', {
              impact: 2,
              uncertainty: 2,
              dependency: 2,
            }),
            makeQuestion('Which data should be imported first?', {
              impact: 5,
              uncertainty: 5,
              dependency: 5,
            }),
          ],
        };
      },
    });
    const project = makeProject();

    const result = await analyzeGaps({ provider, project, model: 'fake-model' });

    expect(observedRequest?.operation).toBe(GAP_ANALYSIS_OPERATION);
    expect(observedRequest?.operationVersion).toBe(GAP_ANALYSIS_OPERATION_VERSION);
    expect(observedRequest?.model).toBe('fake-model');
    expect(observedRequest?.outputSchema?.['type']).toBe('object');
    expect(observedRequest?.systemPrompt).toContain('impact');
    expect(observedRequest?.systemPrompt).toContain(String(MAX_QUESTIONS_PER_GAP_ANALYSIS));

    const sentContext = observedRequest?.input as {
      originalRequest: string;
      requirements: Array<{ id: string; text: string; status: string }>;
      existingQuestions: unknown[];
    };
    expect(sentContext.originalRequest).toBe(project.originalRequest);
    expect(sentContext.requirements).toEqual([
      expect.objectContaining({
        id: requirementId,
        text: 'Users can create and organize weekly study plans.',
        status: 'accepted',
      }),
    ]);
    expect(sentContext).not.toHaveProperty('id');
    expect(sentContext).not.toHaveProperty('revision');
    expect(sentContext).not.toHaveProperty('exportHistory');
    expect(result.questions.map((question) => question.prompt)).toEqual([
      'Which data should be imported first?',
      'Which timezone should the study planner use?',
    ]);
    expect(result.questions.map((question) => question.priorityScore)).toEqual([30, 12]);
    expect(result.duplicatesRemoved).toBe(0);
    expect(project.questions).toEqual([]);
  });

  it('removes duplicate candidates and questions already present in the project', async () => {
    let project = makeProject();
    project = addAiGapAnalysisQuestions(
      project,
      {
        questions: [
          {
            id: 'existing-question',
            prompt: 'Which authentication method should users choose?',
            whyItMatters: 'Authentication affects access and security.',
            responseType: 'single_choice',
            priority: { impact: 4, uncertainty: 3, dependency: 4 },
            options: [
              {
                id: 'existing-option-a',
                label: 'Password',
                tradeoffs: ['Familiar but requires password handling.'],
              },
              {
                id: 'existing-option-b',
                label: 'Passkey',
                tradeoffs: ['Simpler sign-in but needs platform support.'],
              },
            ],
            relatedRequirementIds: [requirementId],
          },
        ],
      },
      { actor: 'ai', now: '2026-01-01T10:02:00.000Z' },
    );

    const provider = new FakeModelProvider({
      respond: () => ({
        questions: [
          makeQuestion('Which authentication method should users choose', {
            impact: 5,
            uncertainty: 5,
            dependency: 5,
          }),
          makeQuestion('Which timezone should the study planner use?', {
            impact: 3,
            uncertainty: 3,
            dependency: 2,
          }),
          makeQuestion('Which timezone should the study planner use!', {
            impact: 2,
            uncertainty: 2,
            dependency: 2,
          }),
        ],
      }),
    });

    const result = await analyzeGaps({ provider, project, model: 'fake-model' });

    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]?.prompt).toBe('Which timezone should the study planner use?');
    expect(result.duplicatesRemoved).toBe(2);
  });

  it('rejects output that links to a requirement outside the current project', async () => {
    const provider = new FakeModelProvider({
      respond: () => ({
        questions: [
          makeQuestion(
            'Which storage strategy is required?',
            { impact: 4, uncertainty: 4, dependency: 4 },
            { relatedRequirementIds: ['invented-requirement-id'] },
          ),
        ],
      }),
    });

    await expect(
      analyzeGaps({ provider, project: makeProject(), model: 'fake-model' }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
  });

  it('rejects an invalid recommended option index and leaves the project unchanged', async () => {
    const project = makeProject();
    const provider = new FakeModelProvider({
      respond: () => ({
        questions: [
          makeQuestion(
            'Which storage strategy is required?',
            { impact: 4, uncertainty: 4, dependency: 4 },
            { recommendedOptionIndex: 7 },
          ),
        ],
      }),
    });

    await expect(analyzeGaps({ provider, project, model: 'fake-model' })).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
    expect(project.questions).toEqual([]);
    expect(project.revision).toBe(2);
  });

  it('rejects a response larger than the allowed question batch', async () => {
    const provider = new FakeModelProvider({
      respond: () => ({
        questions: Array.from({ length: MAX_QUESTIONS_PER_GAP_ANALYSIS + 1 }, (_, index) =>
          makeQuestion(`Which detail ${index} should be decided?`, {
            impact: 3,
            uncertainty: 3,
            dependency: 3,
          }),
        ),
      }),
    });

    await expect(
      analyzeGaps({ provider, project: makeProject(), model: 'fake-model' }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
  });

  it('rejects truncated provider output', async () => {
    const provider: ModelProvider = {
      id: 'truncating-provider',
      capabilities: { structuredOutput: true, streaming: false },
      generate: async <TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> => {
        void request;
        return {
          output: { questions: [] } as TOutput,
          providerId: 'truncating-provider',
          model: 'truncated-model',
          finishReason: 'length',
        };
      },
    };

    await expect(
      analyzeGaps({ provider, project: makeProject(), model: 'truncated-model' }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
  });

  it('uses a documented weighted score and conservative lexical duplicate matching', () => {
    expect(calculateQuestionPriorityScore({ impact: 5, dependency: 4, uncertainty: 3 })).toBe(26);
    expect(
      areDuplicateQuestionPrompts(
        'Which users can access the admin dashboard?',
        'Who can access the admin dashboard',
      ),
    ).toBe(true);
    expect(
      areDuplicateQuestionPrompts(
        'Which storage provider should be selected?',
        'Which users should be allowed to select storage providers?',
      ),
    ).toBe(false);
  });
});
