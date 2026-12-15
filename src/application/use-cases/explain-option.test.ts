import { describe, expect, it } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelRequest,
  type ModelResult,
} from '../ports/model-provider';
import {
  buildClarificationOptionContext,
  buildDecisionOptionContext,
  explainOption,
  EXPLAIN_OPTION_OPERATION,
  EXPLAIN_OPTION_OPERATION_VERSION,
  type OptionExplanationContext,
} from './explain-option';

const timestamp = '2026-12-15T10:00:00.000Z';

function makeProject(): ProjectBrief {
  const base = createProject(
    {
      id: 'option-explanation-project',
      title: 'Local-first study planner',
      originalRequest:
        'Build a private study planner with offline support and optional synchronization.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );

  return parseProjectBrief({
    ...base,
    summary: 'This summary must not be sent to option explanation.',
    requirements: [
      {
        id: 'requirement-offline',
        text: 'Users can create and review plans without a network connection.',
        provenance: 'user',
        status: 'accepted',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-proposed-sync',
        text: 'Consider synchronizing plans to multiple devices.',
        provenance: 'ai_proposed',
        status: 'proposed',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    questions: [
      {
        id: 'question-storage',
        prompt: 'Where should study plans be stored?',
        whyItMatters: 'Storage changes offline behavior, privacy, and synchronization.',
        responseType: 'single_choice',
        status: 'open',
        priority: { impact: 5, uncertainty: 4, dependency: 4 },
        options: [
          {
            id: 'option-local',
            label: 'Local-only storage',
            description: 'Keep plans in the current browser profile.',
            tradeoffs: ['No automatic cross-device synchronization.'],
          },
          {
            id: 'option-cloud',
            label: 'Hosted synchronization',
            description: 'Store plans in a remote service.',
            tradeoffs: ['Requires a trusted backend and account management.'],
          },
        ],
        relatedRequirementIds: ['requirement-offline', 'requirement-proposed-sync'],
        createdAt: timestamp,
      },
    ],
    decisions: [
      {
        id: 'decision-storage',
        question: 'Which persistence approach should the first release use?',
        context: 'The first release must work offline and has no backend.',
        status: 'decided',
        options: [
          {
            id: 'decision-indexeddb',
            label: 'IndexedDB',
            description: 'Structured storage in the browser profile.',
            advantages: ['Supports structured records.'],
            disadvantages: ['Data is not synchronized across devices.'],
            complexity: 'medium',
          },
          {
            id: 'decision-cloud',
            label: 'Hosted database',
            description: 'Store data in a remote database.',
            advantages: ['Supports cross-device access.'],
            disadvantages: ['Requires an operated backend.'],
            costImplications: 'Hosting and operational costs depend on usage.',
            complexity: 'high',
          },
        ],
        selectedOptionId: 'decision-indexeddb',
        decidedAt: timestamp,
        rationale: 'The first release has no backend.',
        relatedRequirementIds: ['requirement-offline', 'requirement-proposed-sync'],
      },
    ],
  });
}

const validOutput = {
  explanation:
    'IndexedDB stores structured records in the current browser profile and can support offline access.',
  bestFitWhen: ['The first release must work without a backend.'],
  tradeoffsAndRisks: ['The browser profile is not automatically synchronized across devices.'],
  unknownsToVerify: ['Define how users back up or move their local data.'],
  fitAssessment: 'strong_fit',
  fitRationale:
    'The accepted requirement calls for offline plan access and the current release has no backend.',
} as const;

describe('build option explanation contexts', () => {
  it('includes one clarification option, its alternatives, and only directly linked accepted requirements', () => {
    const project = makeProject();
    const question = project.questions[0]!;
    const context = buildClarificationOptionContext(project, question, question.options[0]!);

    expect(context).toMatchObject({
      question: question.prompt,
      context: question.whyItMatters,
      option: { label: 'Local-only storage' },
      alternatives: [{ label: 'Hosted synchronization' }],
      relatedAcceptedRequirements: [
        'Users can create and review plans without a network connection.',
      ],
    });
    expect(context).not.toHaveProperty('originalRequest');
    expect(context).not.toHaveProperty('summary');
    expect(JSON.stringify(context)).not.toContain(
      'Consider synchronizing plans to multiple devices.',
    );
    expect(JSON.stringify(context)).not.toContain('option-cloud');
  });

  it('resolves accepted requirements linked from either the question or requirement side', () => {
    const base = makeProject();
    const project = parseProjectBrief({
      ...base,
      requirements: base.requirements.map((requirement) =>
        requirement.id === 'requirement-offline'
          ? {
              ...requirement,
              questionId: 'question-storage',
              decisionId: 'decision-storage',
            }
          : requirement,
      ),
      questions: base.questions.map((question) => ({
        ...question,
        relatedRequirementIds: [],
      })),
      decisions: base.decisions.map((decision) => ({
        ...decision,
        relatedRequirementIds: [],
      })),
    });

    const question = project.questions[0]!;
    const decision = project.decisions[0]!;
    const questionContext = buildClarificationOptionContext(
      project,
      question,
      question.options[0]!,
    );
    const decisionContext = buildDecisionOptionContext(project, decision, decision.options[0]!);

    expect(questionContext.relatedAcceptedRequirements).toEqual([
      'Users can create and review plans without a network connection.',
    ]);
    expect(decisionContext.relatedAcceptedRequirements).toEqual([
      'Users can create and review plans without a network connection.',
    ]);
  });

  it('includes selected-decision status and rationale without sending unrelated project data', () => {
    const project = makeProject();
    const decision = project.decisions[0]!;
    const context = buildDecisionOptionContext(project, decision, decision.options[1]!);

    expect(context).toMatchObject({
      question: decision.question,
      decisionStatus: 'decided',
      currentSelection: 'IndexedDB',
      decisionRationale: 'The first release has no backend.',
      option: {
        label: 'Hosted database',
        costImplications: 'Hosting and operational costs depend on usage.',
      },
      alternatives: [{ label: 'IndexedDB' }],
      relatedAcceptedRequirements: [
        'Users can create and review plans without a network connection.',
      ],
    });
    expect(context).not.toHaveProperty('originalRequest');
    expect(context).not.toHaveProperty('decisionId');
  });
});

describe('explainOption', () => {
  it('sends a scoped, versioned request and returns validated explanation without changing project state', async () => {
    const project = makeProject();
    const question = project.questions[0]!;
    const context = buildClarificationOptionContext(project, question, question.options[0]!);
    let observedRequest: ModelRequest<unknown> | undefined;
    const provider = new FakeModelProvider({
      id: 'fake-option-explainer',
      model: 'fake-model',
      respond: (request) => {
        observedRequest = request;
        return validOutput;
      },
    });

    const result = await explainOption({ provider, model: 'fake-model', context });

    expect(observedRequest?.operation).toBe(EXPLAIN_OPTION_OPERATION);
    expect(observedRequest?.operationVersion).toBe(EXPLAIN_OPTION_OPERATION_VERSION);
    expect(observedRequest?.model).toBe('fake-model');
    expect(observedRequest?.outputSchema?.['type']).toBe('object');
    expect(observedRequest?.systemPrompt).toContain('do not approve it');
    expect(observedRequest?.timeoutMs).toBe(90_000);
    expect(observedRequest?.input).toEqual(context);
    expect(result).toEqual(validOutput);
    expect(project.questions[0]?.status).toBe('open');
    expect(project.revision).toBe(1);
  });

  it('rejects malformed model output with a normalized provider error', async () => {
    const project = makeProject();
    const question = project.questions[0]!;
    const context = buildClarificationOptionContext(project, question, question.options[0]!);
    const provider = new FakeModelProvider({
      respond: () => ({ explanation: 'Missing required fields.' }),
    });

    await expect(explainOption({ provider, model: 'fake-model', context })).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
  });

  it('rejects invalid input before calling the provider', async () => {
    let called = false;
    const provider = new FakeModelProvider({
      respond: () => {
        called = true;
        return validOutput;
      },
    });
    const invalid = {
      question: ' ',
      context: 'reason',
      option: {},
      alternatives: [],
      relatedAcceptedRequirements: [],
    } as unknown as OptionExplanationContext;

    await expect(
      explainOption({ provider, model: 'fake-model', context: invalid }),
    ).rejects.toThrow();
    expect(called).toBe(false);
  });

  it('rejects a truncated provider response without attempting a retry', async () => {
    const provider: ModelProvider = {
      id: 'truncated-provider',
      capabilities: { structuredOutput: true, streaming: false },
      async generate<TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> {
        if (request.operation !== EXPLAIN_OPTION_OPERATION) {
          throw new Error('Unexpected operation.');
        }

        return {
          output: validOutput as TOutput,
          providerId: 'truncated-provider',
          model: 'fake-model',
          finishReason: 'length',
        };
      },
    };
    const project = makeProject();
    const question = project.questions[0]!;
    const context = buildClarificationOptionContext(project, question, question.options[0]!);

    await expect(explainOption({ provider, model: 'fake-model', context })).rejects.toBeInstanceOf(
      ModelProviderError,
    );
  });
});
