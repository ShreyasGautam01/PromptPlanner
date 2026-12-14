import { describe, expect, it } from 'vitest';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelRequest,
  type ModelResult,
} from '../application/ports/model-provider';
import { FakeModelProvider } from '../providers/testing/fake-model-provider';
import { BENCHMARK_CASES, runBenchmark } from './benchmark';

const intentOutput = {
  summary: 'A personal reading tracker that works in a browser.',
  objective: 'Track reading progress for books.',
  targetUsers: ['The individual user'],
  desiredOutcomes: ['Record book details and progress.', 'Mark books as finished.'],
  requirements: [
    { text: 'Allow the user to add a book title and author.' },
    { text: 'Allow the user to record the current page and a short note.' },
    { text: 'Allow the user to update progress and mark a book finished.' },
    { text: 'Keep data on the user’s device and support browser use.' },
  ],
  assumptions: [],
};

const gapOutput = {
  questions: [
    {
      prompt: 'What should happen when an event reaches its registration capacity?',
      whyItMatters:
        'The answer determines whether additional students are blocked, waitlisted, or handled manually.',
      responseType: 'free_text',
      priority: { impact: 5, uncertainty: 5, dependency: 4 },
      options: [],
      relatedRequirementIds: ['req-event-management', 'req-student-registration'],
    },
  ],
};

const consistencyOutput = {
  findings: [
    {
      category: 'requirement_decision_conflict',
      severity: 'high',
      title: 'Local-only offline storage conflicts with cloud-only storage.',
      explanation:
        'The accepted requirement keeps entries on the device and supports offline use, while the decided option requires remote cloud storage and a network connection.',
      suggestedResolution:
        'Review whether local storage, cloud storage, or an explicit synchronization model is intended.',
      entityRefs: [
        { kind: 'requirement', id: 'req-device-only-storage' },
        { kind: 'decision', id: 'decision-cloud-only-storage' },
      ],
    },
  ],
};

function outputFor(operation: string): unknown {
  switch (operation) {
    case 'intent-analysis':
      return intentOutput;
    case 'gap-analysis':
      return gapOutput;
    case 'consistency-check':
      return consistencyOutput;
    default:
      throw new Error('Unexpected benchmark operation.');
  }
}

describe('provider-driven evaluation benchmark', () => {
  it('runs every curated operation through its real application use case', async () => {
    const provider = new FakeModelProvider({
      id: 'benchmark-fake',
      model: 'deterministic-model',
      respond: (request) => outputFor(request.operation),
    });

    const report = await runBenchmark(provider, { model: 'requested-model' });

    expect(report.results.map((result) => result.caseId)).toEqual(
      BENCHMARK_CASES.map((benchmarkCase) => benchmarkCase.id),
    );
    expect(report.results.map((result) => result.applicationValidationPassed)).toEqual([
      true,
      true,
      true,
    ]);
    expect(report.summary).toMatchObject({
      casesAttempted: 3,
      casesPassed: 3,
      casesFailed: 0,
      validationPassRate: 100,
      inputTokens: null,
      outputTokens: null,
      casesWithUsage: 0,
    });
    expect(report.results[0]?.output).toMatchObject({ objective: intentOutput.objective });
    expect(report.results[1]?.output).toMatchObject({ questions: [{ priorityScore: 28 }] });
    expect(report.results[2]?.output).toMatchObject({
      findings: [{ category: 'requirement_decision_conflict' }],
    });
  });

  it('records provider timing and known token usage without persisting request content', async () => {
    const provider: ModelProvider = {
      id: 'measured-provider',
      capabilities: { structuredOutput: true, streaming: false },
      async generate<TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> {
        return {
          output: outputFor(request.operation) as TOutput,
          providerId: 'measured-provider',
          model: 'resolved-model',
          finishReason: 'stop',
          usage: { inputTokens: 100, outputTokens: 25 },
        };
      },
    };

    const report = await runBenchmark(provider, {
      model: 'requested-model',
      cases: [BENCHMARK_CASES[0]!],
    });

    expect(report.results[0]).toMatchObject({
      model: 'resolved-model',
      applicationValidationPassed: true,
      finishReason: 'stop',
      usage: { inputTokens: 100, outputTokens: 25 },
    });
    expect(report.summary).toMatchObject({
      inputTokens: 100,
      outputTokens: 25,
      casesWithUsage: 1,
    });
    expect(report.results[0]?.providerLatencyMs).toEqual(expect.any(Number));
    expect(JSON.stringify(report)).not.toContain(intentOutput.requirements[0]?.text);
    expect(JSON.stringify(report)).not.toContain('I need a very small app');
  });

  it('records invalid application output and continues with the remaining cases', async () => {
    const provider = new FakeModelProvider({
      id: 'partially-invalid',
      respond: (request) =>
        request.operation === 'gap-analysis'
          ? {
              questions: [
                {
                  prompt: 'Which requirement does this concern?',
                  whyItMatters: 'This should be rejected because the reference is unknown.',
                  responseType: 'free_text',
                  priority: { impact: 3, uncertainty: 3, dependency: 3 },
                  options: [],
                  relatedRequirementIds: ['does-not-exist'],
                },
              ],
            }
          : outputFor(request.operation),
    });

    const report = await runBenchmark(provider, {
      model: 'test-model',
      cases: BENCHMARK_CASES,
    });

    expect(report.results.map((result) => result.applicationValidationPassed)).toEqual([
      true,
      false,
      true,
    ]);
    expect(report.results[1]).toMatchObject({
      errorCode: 'invalid_response',
      applicationValidationPassed: false,
    });
    expect(report.summary).toMatchObject({
      casesAttempted: 3,
      casesPassed: 2,
      casesFailed: 1,
      validationPassRate: 66.7,
    });
    expect(report.results[1]).not.toHaveProperty('output');
  });

  it('exposes only a normalized error code, not provider error text', async () => {
    const provider = new FakeModelProvider({
      id: 'failed-provider',
      respond: () => {
        throw new ModelProviderError(
          'rate_limited',
          'Sensitive upstream details and credential-like text must not be copied.',
          { providerId: 'failed-provider', retryable: true },
        );
      },
    });

    const report = await runBenchmark(provider, {
      model: 'test-model',
      cases: [BENCHMARK_CASES[0]!],
    });

    expect(report.results[0]).toMatchObject({
      applicationValidationPassed: false,
      errorCode: 'rate_limited',
    });
    expect(JSON.stringify(report)).not.toContain('Sensitive upstream details');
  });

  it('rejects an empty case set and a blank model before making provider calls', async () => {
    const provider = new FakeModelProvider({
      respond: () => {
        throw new Error('The provider should not be called.');
      },
    });

    await expect(runBenchmark(provider, { model: 'test-model', cases: [] })).rejects.toThrow(
      'at least one case',
    );
    await expect(runBenchmark(provider, { model: '   ' })).rejects.toThrow(
      'model identifier is required',
    );
  });
});
