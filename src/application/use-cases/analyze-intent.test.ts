import { describe, expect, it } from 'vitest';
import type { ModelProvider, ModelRequest, ModelResult } from '../ports/model-provider';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import { createProject } from '../../domain/project/project.lifecycle';
import {
  analyzeIntent,
  INTENT_ANALYSIS_OPERATION,
  INTENT_ANALYSIS_OPERATION_VERSION,
} from './analyze-intent';

const timestamp = '2026-12-06T11:00:00.000Z';

function makeProject() {
  return createProject(
    {
      id: 'analyze-intent-test',
      originalRequest: 'Build a small local-first study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );
}

const analysis = {
  summary: 'A local-first planner for organizing study work.',
  objective: 'Help one person plan and track study sessions.',
  targetUsers: ['A person organizing their own study schedule.'],
  desiredOutcomes: ['A clear weekly study plan.'],
  requirements: [
    {
      text: 'Users can create and edit study plans.',
      rationale: 'Creating and maintaining plans is central to the request.',
    },
  ],
  assumptions: [
    {
      statement: 'The initial version is for one person rather than a shared group.',
      rationale: 'The request does not mention collaboration.',
    },
  ],
};

describe('analyzeIntent', () => {
  it('sends only the original request and workflow metadata to a versioned provider operation', async () => {
    let observedRequest:
      | {
          operation: string;
          operationVersion: number;
          input: unknown;
          systemPrompt?: string;
          outputSchema?: Readonly<Record<string, unknown>>;
          model?: string;
        }
      | undefined;
    const provider = new FakeModelProvider({
      id: 'fake-intent-provider',
      model: 'fake-model',
      respond: (request) => {
        observedRequest = request as typeof observedRequest;
        return analysis;
      },
    });
    const project = makeProject();

    await expect(analyzeIntent({ provider, project, model: 'fake-model' })).resolves.toEqual(
      analysis,
    );

    expect(observedRequest?.operation).toBe(INTENT_ANALYSIS_OPERATION);
    expect(observedRequest?.operationVersion).toBe(INTENT_ANALYSIS_OPERATION_VERSION);
    expect(observedRequest?.model).toBe('fake-model');
    expect(observedRequest?.input).toEqual({
      originalRequest: project.originalRequest,
      workflowMode: project.workflowMode,
      taskCategory: project.taskCategory,
    });
    expect(observedRequest?.systemPrompt).toContain('careful requirements analyst');
    expect(observedRequest?.outputSchema?.['type']).toBe('object');
    expect(project.requirements).toEqual([]);
    expect(project.assumptions).toEqual([]);
  });

  it('rejects malformed structured output without changing canonical project data', async () => {
    const provider = new FakeModelProvider({
      respond: () => ({ summary: 'Missing required analysis fields.' }),
    });
    const project = makeProject();

    await expect(analyzeIntent({ provider, project, model: 'fake-model' })).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
    expect(project.requirements).toEqual([]);
    expect(project.assumptions).toEqual([]);
  });

  it('rejects a truncated provider response rather than accepting incomplete JSON', async () => {
    const provider: ModelProvider = {
      id: 'truncating-provider',
      capabilities: { structuredOutput: true, streaming: false },
      generate: async <TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> => {
        void request;
        return {
          output: analysis as TOutput,
          providerId: 'truncating-provider',
          model: 'truncated-model',
          finishReason: 'length',
        };
      },
    };

    await expect(
      analyzeIntent({ provider, project: makeProject(), model: 'truncated-model' }),
    ).rejects.toMatchObject({
      code: 'invalid_response',
      providerId: 'truncating-provider',
    });
  });
});
