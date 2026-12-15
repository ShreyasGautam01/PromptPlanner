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
  buildApproachComparisonContext,
  compareImplementationApproaches,
  COMPARE_APPROACHES_OPERATION,
  COMPARE_APPROACHES_OPERATION_VERSION,
  type ApproachComparison,
  type ApproachComparisonContext,
} from './compare-approaches';

const timestamp = '2026-12-15T10:00:00.000Z';

function makeProject(): ProjectBrief {
  const base = createProject(
    {
      id: 'approach-comparison-project',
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
    summary: 'This project summary must not be sent to comparison.',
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
        id: 'requirement-privacy',
        text: 'Personal study data must remain under the users control.',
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
    decisions: [
      {
        id: 'decision-storage',
        question: 'Which persistence approach should the first release use?',
        context: 'The first release must work offline and has no operated backend.',
        status: 'pending',
        options: [
          {
            id: 'decision-indexeddb',
            label: 'IndexedDB',
            description: 'Structured storage in the current browser profile.',
            advantages: ['Supports structured records.'],
            disadvantages: ['Does not automatically synchronize across devices.'],
            complexity: 'medium',
          },
          {
            id: 'decision-cloud',
            label: 'Hosted database',
            description: 'Store plans in a remote database.',
            advantages: ['Can support cross-device access.'],
            disadvantages: ['Requires an operated backend and a security design.'],
            costImplications: 'Hosting and operations have ongoing costs.',
            complexity: 'high',
          },
          {
            id: 'decision-files',
            label: 'User-managed file export',
            description: 'Store data locally and let users move backup files manually.',
            advantages: ['No hosted service is required.'],
            disadvantages: ['Synchronization is a manual process.'],
            complexity: 'low',
          },
        ],
        relatedRequirementIds: ['requirement-offline', 'requirement-proposed-sync'],
      },
    ],
  });
}

const validOutput: ApproachComparison = {
  summary:
    'IndexedDB best matches immediate offline use, while a hosted database adds synchronization at the cost of operating a backend.',
  criteria: [
    {
      name: 'Offline operation',
      importance: 'critical',
      assessments: [
        { optionKey: 'option-01', assessment: 'Works locally in the browser profile.' },
        {
          optionKey: 'option-02',
          assessment: 'Offline behavior requires an additional client-side cache.',
        },
        {
          optionKey: 'option-03',
          assessment: 'Local files can be opened without a network connection.',
        },
      ],
    },
    {
      name: 'Operational burden',
      importance: 'high',
      assessments: [
        { optionKey: 'option-01', assessment: 'No hosted backend is required.' },
        {
          optionKey: 'option-02',
          assessment: 'Requires service operation, monitoring, and security work.',
        },
        {
          optionKey: 'option-03',
          assessment: 'The application avoids a hosted service, but users manage file movement.',
        },
      ],
    },
  ],
  optionSummaries: [
    {
      optionKey: 'option-01',
      strengths: ['Supports structured local records.'],
      drawbacks: ['Does not provide built-in cross-device synchronization.'],
      fitAssessment: 'strong_fit',
      fitRationale: 'It aligns with the stated offline-first release constraint.',
    },
    {
      optionKey: 'option-02',
      strengths: ['Can support cross-device access.'],
      drawbacks: ['Requires an operated backend and a security design.'],
      fitAssessment: 'weak_fit',
      fitRationale: 'The current release has no backend and prioritizes offline use.',
    },
    {
      optionKey: 'option-03',
      strengths: ['Avoids operating a hosted backend.'],
      drawbacks: ['Moving data between devices is manual.'],
      fitAssessment: 'conditional_fit',
      fitRationale: 'It preserves local operation but adds manual work for users.',
    },
  ],
  keyTradeoffs: [
    {
      title: 'Local control versus automatic synchronization',
      implication:
        'The local approaches reduce service operation but require manual data movement.',
    },
  ],
  unknownsToVerify: [
    'Confirm the expected backup and restore workflow before choosing file exports.',
  ],
  recommendation: {
    outcome: 'preferred_option',
    optionKey: 'option-01',
    rationale:
      'IndexedDB is the closest match to the accepted offline requirement and current scope.',
    confidence: 'moderate',
  },
};

describe('buildApproachComparisonContext', () => {
  it('includes every decision option and only directly linked accepted requirements', () => {
    const project = makeProject();
    const decision = project.decisions[0]!;
    const context = buildApproachComparisonContext(project, decision);

    expect(context.options.map((option) => [option.optionKey, option.label])).toEqual([
      ['option-01', 'IndexedDB'],
      ['option-02', 'Hosted database'],
      ['option-03', 'User-managed file export'],
    ]);
    expect(context.relatedAcceptedRequirements).toEqual([
      'Users can create and review plans without a network connection.',
    ]);
    expect(JSON.stringify(context)).not.toContain('Consider synchronizing plans');
    expect(JSON.stringify(context)).not.toContain('approach-comparison-project');
    expect(JSON.stringify(context)).not.toContain('decision-storage');
    expect(JSON.stringify(context)).not.toContain('requirement-offline');
    expect(JSON.stringify(context)).not.toContain('This project summary must not be sent');
    expect(JSON.stringify(context)).not.toContain('originalRequest');
  });

  it('resolves accepted requirements linked from either the decision or requirement side', () => {
    const base = makeProject();
    const project = parseProjectBrief({
      ...base,
      requirements: base.requirements.map((requirement) =>
        requirement.id === 'requirement-privacy'
          ? { ...requirement, decisionId: 'decision-storage' }
          : requirement,
      ),
      decisions: base.decisions.map((decision) => ({
        ...decision,
        relatedRequirementIds: [],
      })),
    });
    const context = buildApproachComparisonContext(project, project.decisions[0]!);

    expect(context.relatedAcceptedRequirements).toEqual([
      'Personal study data must remain under the users control.',
    ]);
  });

  it('preserves the recorded selection status without turning it into a new approval', () => {
    const base = makeProject();
    const project = parseProjectBrief({
      ...base,
      decisions: base.decisions.map((decision) => ({
        ...decision,
        status: 'decided',
        selectedOptionId: 'decision-indexeddb',
        decidedAt: timestamp,
        rationale: 'Selected earlier by the user.',
      })),
    });
    const context = buildApproachComparisonContext(project, project.decisions[0]!);

    expect(context.decisionStatus).toBe('decided');
    expect(context.currentSelection).toBe('IndexedDB');
    expect(context.decisionRationale).toBe('Selected earlier by the user.');
  });
});

describe('compareImplementationApproaches', () => {
  it('sends a scoped versioned comparison request and returns validated output without mutating the project', async () => {
    const project = makeProject();
    const context = buildApproachComparisonContext(project, project.decisions[0]!);
    let observedRequest: ModelRequest<unknown> | undefined;
    const provider = new FakeModelProvider({
      id: 'fake-approach-comparer',
      model: 'fake-model',
      respond: (request) => {
        observedRequest = request;
        return validOutput;
      },
    });

    const result = await compareImplementationApproaches({
      provider,
      model: 'fake-model',
      context,
    });

    expect(observedRequest?.operation).toBe(COMPARE_APPROACHES_OPERATION);
    expect(observedRequest?.operationVersion).toBe(COMPARE_APPROACHES_OPERATION_VERSION);
    expect(observedRequest?.model).toBe('fake-model');
    expect(observedRequest?.outputSchema?.['type']).toBe('object');
    expect(observedRequest?.input).toEqual(context);
    expect(result).toEqual(validOutput);
    expect(project.decisions[0]?.status).toBe('pending');
    expect(project.decisions[0]?.selectedOptionId).toBeUndefined();
    expect(project.revision).toBe(1);
  });

  it('rejects a comparison that omits or duplicates an option in a criterion', async () => {
    const project = makeProject();
    const context = buildApproachComparisonContext(project, project.decisions[0]!);
    const invalid = structuredClone(validOutput);
    invalid.criteria[0]!.assessments.pop();
    const provider = new FakeModelProvider({ respond: () => invalid });

    await expect(
      compareImplementationApproaches({ provider, model: 'fake-model', context }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('rejects a recommendation for an option that was not supplied', async () => {
    const project = makeProject();
    const context = buildApproachComparisonContext(project, project.decisions[0]!);
    const invalid = structuredClone(validOutput);
    invalid.recommendation.optionKey = 'option-12';
    const provider = new FakeModelProvider({ respond: () => invalid });

    await expect(
      compareImplementationApproaches({ provider, model: 'fake-model', context }),
    ).rejects.toBeInstanceOf(ModelProviderError);
  });

  it('rejects invalid input before calling the provider', async () => {
    const project = makeProject();
    const context = buildApproachComparisonContext(project, project.decisions[0]!);
    let called = false;
    const provider = new FakeModelProvider({
      respond: () => {
        called = true;
        return validOutput;
      },
    });
    const invalid = { ...context, options: [] } as unknown as ApproachComparisonContext;

    await expect(
      compareImplementationApproaches({ provider, model: 'fake-model', context: invalid }),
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
        if (request.operation !== COMPARE_APPROACHES_OPERATION) {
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
    const context = buildApproachComparisonContext(project, project.decisions[0]!);

    await expect(
      compareImplementationApproaches({ provider, model: 'fake-model', context }),
    ).rejects.toBeInstanceOf(ModelProviderError);
  });
});
