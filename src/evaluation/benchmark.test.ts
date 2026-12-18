import { describe, expect, it, vi } from 'vitest';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelRequest,
  type ModelResult,
} from '../application/ports/model-provider';
import { FakeModelProvider } from '../providers/testing/fake-model-provider';
import { BENCHMARK_CASES, BENCHMARK_VERSION, runBenchmark } from './benchmark';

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

const debuggingIntentOutput = {
  summary: 'A diagnostic task for a Python CSV import failure.',
  objective:
    'Reproduce the import failure and establish its cause without modifying the source file.',
  targetUsers: ['The developer maintaining the import script'],
  desiredOutcomes: ['An evidence-backed diagnosis.', 'A safe correction and regression test.'],
  requirements: [
    { text: 'Verify the actual input encoding before changing decoding behavior.' },
    { text: 'Preserve the original file and do not silently discard or replace invalid data.' },
    { text: 'Add a regression test for the reproduced failure.' },
  ],
  assumptions: [],
};

const generalIntentOutput = {
  summary: 'A practical one-day apartment decluttering plan.',
  objective: 'Organize a low-cost decluttering session within the available Saturday time window.',
  targetUsers: ['The user and one helper'],
  desiredOutcomes: ['A room-by-room checklist.', 'Short breaks and a clear stopping point.'],
  requirements: [
    { text: 'Keep the plan within Saturday from 9 AM to 4 PM.' },
    { text: 'Organize the checklist by room and include short breaks.' },
    { text: 'Sort items before deciding whether to discard them.' },
    { text: 'Do not require storage-furniture purchases or Sunday work.' },
  ],
  assumptions: [],
};

const businessIntentOutput = {
  summary: 'A single-day book sale at a community fair.',
  objective:
    'Plan a one-time pop-up sale within the recorded budget, time, and staffing constraints.',
  targetUsers: ['The bookshop owner and two volunteers'],
  desiredOutcomes: [
    'A short setup, operation, and closing checklist.',
    'A break-even estimate that makes unknown prices and costs explicit.',
  ],
  requirements: [
    { text: 'Keep the combined booth fee and temporary supplies at or below $120.' },
    { text: 'Operate on Saturday from 10:00 to 16:00 with two volunteers and no hiring.' },
    { text: 'Reuse existing display materials where practical.' },
    { text: 'State unknown selling prices and costs rather than inventing them.' },
    { text: 'Keep the plan limited to one event.' },
  ],
  assumptions: [],
};
const dataAnalysisIntentOutput = {
  summary:
    'An aggregate analysis of the association between weekly advertising spend and unit sales.',
  objective:
    'Describe whether weekly advertising spend and unit sales move together across product categories without making a causal claim.',
  targetUsers: ['The commercial analytics team'],
  desiredOutcomes: [
    'A concise executive summary of the observed association.',
    'A chart and an explicit account of design and data limitations.',
  ],
  requirements: [
    { text: 'Analyze 18 months of weekly unit sales and advertising spend by product category.' },
    { text: 'Describe association rather than claiming that advertising caused sales changes.' },
    { text: 'Do not calculate ROI without price and margin data.' },
    { text: 'Use aggregate results and do not expose store- or customer-level identifiers.' },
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
      relatedRequirementIds: [],
    },
  ],
};

const debuggingGapOutput = {
  questions: [
    {
      prompt:
        'After the apparent stop, does the original development-server process still own port 5173?',
      whyItMatters:
        'This distinguishes a server process that remained active from a different process that acquired the port.',
      responseType: 'free_text',
      priority: { impact: 5, uncertainty: 4, dependency: 4 },
      options: [],
      relatedRequirementIds: ['req-debug-port-5173'],
    },
  ],
};

const researchGapOutput = {
  questions: [
    {
      prompt:
        'Should factual correctness be scored for each individual claim or once for the answer as a whole?',
      whyItMatters:
        'The scoring unit changes how partial correctness is counted and whether results remain comparable across chunking approaches.',
      responseType: 'free_text',
      priority: { impact: 5, uncertainty: 4, dependency: 4 },
      options: [],
      relatedRequirementIds: ['req-rag-correctness-citations'],
    },
  ],
};
const forecastGapOutput = {
  questions: [
    {
      prompt:
        'At each historical forecast origin, which promotion fields and events were already confirmed and available to the forecasting process?',
      whyItMatters:
        'A promotion added or changed after a forecast date was not available at that time; using it in a historical input would leak future information and overstate backtest performance.',
      responseType: 'free_text',
      priority: { impact: 5, uncertainty: 5, dependency: 5 },
      options: [],
      relatedRequirementIds: ['req-demand-information-cutoff'],
    },
  ],
};

const writingGapOutput = {
  questions: [
    {
      prompt: 'Which board-approved source notes will be supplied for this month’s newsletter?',
      whyItMatters:
        'The approved source material determines which dates, totals, and achievements can be stated without inventing facts.',
      responseType: 'free_text',
      priority: { impact: 5, uncertainty: 4, dependency: 4 },
      options: [],
      relatedRequirementIds: ['req-newsletter-approved-facts'],
    },
  ],
};

const learningGapOutput = {
  questions: [
    {
      prompt:
        'What practical SQL task should a learner be able to complete independently at the end of week six?',
      whyItMatters:
        'A concrete completion outcome determines which query skills need practice and how the final exercises should be calibrated.',
      responseType: 'free_text',
      priority: { impact: 4, uncertainty: 4, dependency: 3 },
      options: [],
      relatedRequirementIds: ['req-sql-practice-schedule'],
    },
  ],
};

const gardenGapOutput = {
  questions: [
    {
      prompt: 'Where can the green waste from the three garden beds be taken after the cleanup?',
      whyItMatters:
        'The available disposal route determines whether volunteers need to separate compostable material, arrange collection, or plan transport.',
      responseType: 'free_text',
      priority: { impact: 4, uncertainty: 4, dependency: 4 },
      options: [],
      relatedRequirementIds: ['req-garden-disposal'],
    },
  ],
};

function consistencyFinding(entityRefs: Array<{ kind: 'requirement' | 'decision'; id: string }>) {
  return {
    category: entityRefs.some((reference) => reference.kind === 'decision')
      ? 'requirement_decision_conflict'
      : 'requirement_conflict',
    severity: 'high',
    title: 'The selected project commitments cannot both hold.',
    explanation:
      'The linked commitments prescribe mutually exclusive behavior for the same situation.',
    suggestedResolution: 'Clarify which commitment should govern the overlapping situation.',
    entityRefs,
  };
}

function outputFor(request: { operation: string; input: unknown }): unknown {
  const input = request.input as {
    originalRequest?: string;
    requirements?: Array<{ id: string }>;
    decisions?: Array<{ id: string }>;
  };

  switch (request.operation) {
    case 'intent-analysis':
      if (input.originalRequest?.includes('18 months of weekly sales and advertising-spend data'))
        return dataAnalysisIntentOutput;
      if (input.originalRequest?.includes('CSV import script')) return debuggingIntentOutput;
      if (input.originalRequest?.includes('decluttering session')) return generalIntentOutput;
      if (input.originalRequest?.includes('one-time pop-up book sale')) return businessIntentOutput;
      return intentOutput;
    case 'gap-analysis':
      if (input.originalRequest?.includes('four-week-ahead weekly demand forecast'))
        return forecastGapOutput;
      if (input.originalRequest?.includes('port 5173')) return debuggingGapOutput;
      if (input.originalRequest?.includes('fixed public evaluation benchmark'))
        return researchGapOutput;
      if (input.originalRequest?.includes('monthly email newsletter')) return writingGapOutput;
      if (input.originalRequest?.includes('six-week SQL self-study')) return learningGapOutput;
      if (input.originalRequest?.includes('one-day Saturday cleanup')) return gardenGapOutput;
      return gapOutput;
    case 'consistency-check': {
      if (input.originalRequest?.includes('private lab notebook')) {
        const requirement = input.requirements?.[0];
        const decision = input.decisions?.[0];
        return {
          findings:
            requirement && decision
              ? [
                  consistencyFinding([
                    { kind: 'requirement', id: requirement.id },
                    { kind: 'decision', id: decision.id },
                  ]),
                ]
              : [],
        };
      }

      if (input.originalRequest?.includes('one weekly demand-forecast accuracy report')) {
        const [first, second] = input.requirements ?? [];
        return {
          findings:
            first && second
              ? [
                  consistencyFinding([
                    { kind: 'requirement', id: first.id },
                    { kind: 'requirement', id: second.id },
                  ]),
                ]
              : [],
        };
      }

      if (
        input.originalRequest?.includes('refund policy') ||
        input.originalRequest?.includes('standard hotel reservation')
      ) {
        const [first, second] = input.requirements ?? [];
        return {
          findings:
            first && second
              ? [
                  consistencyFinding([
                    { kind: 'requirement', id: first.id },
                    { kind: 'requirement', id: second.id },
                  ]),
                ]
              : [],
        };
      }

      // The research, offline-sync, permission-scope, and account-deletion cases are negative controls.
      return { findings: [] };
    }
    default:
      throw new Error('Unexpected benchmark operation.');
  }
}

describe('provider-driven evaluation benchmark', () => {
  it('runs every curated operation through its real application use case', async () => {
    const capturedResearchGapContexts: unknown[] = [];
    const capturedWritingGapContexts: unknown[] = [];
    const capturedLearningGapContexts: unknown[] = [];
    const capturedGardenGapContexts: unknown[] = [];
    const capturedForecastGapContexts: unknown[] = [];
    const provider = new FakeModelProvider({
      id: 'benchmark-fake',
      model: 'deterministic-model',
      respond: (request) => {
        if (request.operation === 'gap-analysis') {
          const originalRequest = (request.input as { originalRequest?: string }).originalRequest;
          if (originalRequest?.includes('fixed public evaluation benchmark')) {
            capturedResearchGapContexts.push(request.input);
          } else if (originalRequest?.includes('monthly email newsletter')) {
            capturedWritingGapContexts.push(request.input);
          } else if (originalRequest?.includes('six-week SQL self-study')) {
            capturedLearningGapContexts.push(request.input);
          } else if (originalRequest?.includes('one-day Saturday cleanup')) {
            capturedGardenGapContexts.push(request.input);
          } else if (originalRequest?.includes('four-week-ahead weekly demand forecast')) {
            capturedForecastGapContexts.push(request.input);
          }
        }
        return outputFor(request);
      },
    });

    const report = await runBenchmark(provider, { model: 'requested-model' });

    expect(report.results.map((result) => result.caseId)).toEqual(
      BENCHMARK_CASES.map((benchmarkCase) => benchmarkCase.id),
    );
    expect(report.benchmarkVersion).toBe(BENCHMARK_VERSION);
    expect(report.benchmarkVersion).toBe('6.0.0');
    expect(report.results.every((result) => result.applicationValidationPassed)).toBe(true);
    expect(report.summary).toMatchObject({
      casesAttempted: 25,
      casesPassed: 25,
      casesFailed: 0,
      validationPassRate: 100,
      inputTokens: null,
      outputTokens: null,
      casesWithUsage: 0,
    });
    expect(report.results[0]).toMatchObject({
      taskCategory: 'software',
      output: { objective: intentOutput.objective },
    });

    const dataAnalysisIntent = report.results.find(
      (result) => result.caseId === 'intent/data-analysis-observational-advertising-v1',
    );
    expect(dataAnalysisIntent).toMatchObject({
      taskCategory: 'data_analysis',
      output: {
        objective: expect.stringContaining('without making a causal claim'),
        requirements: expect.arrayContaining([
          expect.objectContaining({ text: expect.stringContaining('Do not calculate ROI') }),
        ]),
      },
    });

    const firstGap = report.results.find(
      (result) => result.caseId === 'gaps/campus-event-registration-v1',
    );
    expect(firstGap?.output).toMatchObject({ questions: [{ priorityScore: 28 }] });

    const businessIntent = report.results.find(
      (result) => result.caseId === 'intent/business-pop-up-book-sale-v1',
    );
    expect(businessIntent?.output).toMatchObject({
      requirements: expect.arrayContaining([
        expect.objectContaining({ text: expect.stringContaining('$120') }),
      ]),
    });

    const debuggingGap = report.results.find(
      (result) => result.caseId === 'gaps/debugging-dev-server-port-v1',
    );
    expect(debuggingGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-debug-port-5173'] }],
    });

    const researchGap = report.results.find(
      (result) => result.caseId === 'gaps/research-rag-evaluation-protocol-v1',
    );
    expect(researchGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-rag-correctness-citations'] }],
    });
    expect(capturedResearchGapContexts).toHaveLength(1);
    expect(capturedResearchGapContexts[0]).toMatchObject({
      existingQuestions: [
        {
          prompt: 'Which evaluation benchmark and version should be used?',
          status: 'answered',
          answerSummary: expect.stringContaining('2.1'),
        },
        {
          prompt: 'Should results be segmented by individual employee team?',
          status: 'skipped',
        },
      ],
    });
    expect(capturedWritingGapContexts).toHaveLength(1);
    expect(capturedWritingGapContexts[0]).toMatchObject({
      existingQuestions: [
        { prompt: 'Which channel should carry the newsletter?', status: 'answered' },
        { prompt: 'Who is the newsletter audience?', status: 'answered' },
      ],
      decisions: [
        {
          question: 'What editorial tone should be used?',
          status: 'decided',
          selectedChoice: 'Warm and neutral',
        },
      ],
    });

    const newsletterGap = report.results.find(
      (result) => result.caseId === 'gaps/writing-nonprofit-newsletter-v1',
    );
    expect(newsletterGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-newsletter-approved-facts'] }],
    });

    expect(capturedLearningGapContexts).toHaveLength(1);
    expect(capturedLearningGapContexts[0]).toMatchObject({
      existingQuestions: [{ prompt: 'How much study time is available?', status: 'answered' }],
      decisions: [
        {
          question: 'Which SQL environment should the exercises use?',
          status: 'decided',
          selectedChoice: 'SQLite',
        },
      ],
    });
    const learningGap = report.results.find(
      (result) => result.caseId === 'gaps/learning-sql-self-study-v1',
    );
    expect(learningGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-sql-practice-schedule'] }],
    });

    expect(capturedGardenGapContexts).toHaveLength(1);
    expect(capturedGardenGapContexts[0]).toMatchObject({
      existingQuestions: [
        { prompt: 'How many volunteers are available?', status: 'answered' },
        { prompt: 'How long can volunteers work?', status: 'answered' },
      ],
    });
    const gardenGap = report.results.find(
      (result) => result.caseId === 'gaps/general-community-garden-day-v1',
    );
    expect(gardenGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-garden-disposal'] }],
    });

    expect(capturedForecastGapContexts).toHaveLength(1);
    expect(capturedForecastGapContexts[0]).toMatchObject({
      existingQuestions: [
        {
          prompt: 'Which forecast horizon should be evaluated first?',
          status: 'answered',
          answerSummary: expect.stringContaining('Four weeks ahead'),
        },
        {
          prompt: 'How should historical forecast performance be evaluated?',
          status: 'answered',
        },
      ],
      decisions: [
        {
          question: 'What forecast grain should be used?',
          status: 'decided',
          selectedChoice: 'Weekly unit sales by store and product category',
        },
      ],
    });
    const forecastGap = report.results.find(
      (result) => result.caseId === 'gaps/data-analysis-demand-forecast-information-cutoff-v1',
    );
    expect(forecastGap?.output).toMatchObject({
      questions: [{ relatedRequirementIds: ['req-demand-information-cutoff'] }],
    });

    const consistencyRuns = report.results.filter(
      (result) => result.operation === 'consistency-check',
    );
    expect(consistencyRuns).toHaveLength(
      BENCHMARK_CASES.filter((benchmarkCase) => benchmarkCase.operation === 'consistency-check')
        .length,
    );
    expect(consistencyRuns[0]?.output).toMatchObject({
      findings: [{ category: 'requirement_decision_conflict' }],
    });
    expect(consistencyRuns[1]?.output).toMatchObject({
      findings: [{ category: 'requirement_conflict' }],
    });
    expect(consistencyRuns[2]?.output).toMatchObject({ findings: [] });
    expect(consistencyRuns[3]?.output).toMatchObject({ findings: [] });
    expect(consistencyRuns[4]?.output).toMatchObject({ findings: [] });
    expect(consistencyRuns[5]?.output).toMatchObject({
      findings: [
        {
          category: 'requirement_conflict',
          entityRefs: expect.arrayContaining([
            { kind: 'requirement', id: 'req-booking-free-cancel-24h' },
            { kind: 'requirement', id: 'req-booking-charge-48h' },
          ]),
        },
      ],
    });
    expect(consistencyRuns[6]?.output).toMatchObject({ findings: [] });
    expect(consistencyRuns[7]?.output).toMatchObject({
      findings: [
        {
          category: 'requirement_conflict',
          entityRefs: expect.arrayContaining([
            { kind: 'requirement', id: 'req-forecast-wape-weighted-definition' },
            { kind: 'requirement', id: 'req-forecast-wape-unweighted-definition' },
          ]),
        },
      ],
    });
  });

  it('keeps the case set versioned, uniquely identified, and spread across task categories', () => {
    expect(new Set(BENCHMARK_CASES.map((benchmarkCase) => benchmarkCase.id)).size).toBe(
      BENCHMARK_CASES.length,
    );
    expect(
      new Set(BENCHMARK_CASES.map((benchmarkCase) => benchmarkCase.project.taskCategory)),
    ).toEqual(
      new Set([
        'software',
        'learning',
        'writing',
        'research',
        'data_analysis',
        'business',
        'debugging',
        'general',
      ]),
    );
    expect(
      new Set(
        BENCHMARK_CASES.filter(
          (benchmarkCase) => benchmarkCase.operation === 'intent-analysis',
        ).map((benchmarkCase) => benchmarkCase.project.taskCategory),
      ),
    ).toEqual(
      new Set([
        'software',
        'learning',
        'writing',
        'research',
        'debugging',
        'general',
        'business',
        'data_analysis',
      ]),
    );
    expect(
      BENCHMARK_CASES.filter((benchmarkCase) => benchmarkCase.operation === 'intent-analysis'),
    ).toHaveLength(8);
    expect(
      BENCHMARK_CASES.filter((benchmarkCase) => benchmarkCase.operation === 'gap-analysis'),
    ).toHaveLength(9);
    expect(
      BENCHMARK_CASES.filter((benchmarkCase) => benchmarkCase.operation === 'consistency-check'),
    ).toHaveLength(8);
  });

  it('records provider timing and known token usage without copying the original request', async () => {
    const provider: ModelProvider = {
      id: 'measured-provider',
      capabilities: { structuredOutput: true, streaming: false },
      async generate<TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> {
        return {
          output: outputFor(request) as TOutput,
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
    expect(JSON.stringify(report)).not.toContain('I need a very small app');
  });

  it('records invalid application output and continues with the remaining cases', async () => {
    const provider = new FakeModelProvider({
      id: 'partially-invalid',
      respond: (request) => {
        const input = request.input as { originalRequest?: string };
        if (
          request.operation === 'gap-analysis' &&
          input.originalRequest?.includes('campus events app')
        ) {
          return {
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
          };
        }
        return outputFor(request);
      },
    });

    const report = await runBenchmark(provider, {
      model: 'test-model',
      cases: BENCHMARK_CASES,
    });

    const failedGap = report.results.find(
      (result) => result.caseId === 'gaps/campus-event-registration-v1',
    );
    expect(failedGap).toMatchObject({
      errorCode: 'invalid_response',
      applicationValidationPassed: false,
    });
    expect(report.summary).toMatchObject({
      casesAttempted: 25,
      casesPassed: 24,
      casesFailed: 1,
      validationPassRate: 96,
    });
    expect(failedGap).not.toHaveProperty('output');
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
  it('reports progress and stops before starting further cases after cancellation', async () => {
    const controller = new AbortController();
    const onCaseStart = vi.fn();
    let calls = 0;
    const provider: ModelProvider = {
      id: 'cancellable-provider',
      capabilities: { structuredOutput: true, streaming: false },
      async generate<TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> {
        calls += 1;
        const output = outputFor(request) as TOutput;
        controller.abort();
        return {
          output,
          providerId: 'cancellable-provider',
          model: 'cancellable-model',
          finishReason: 'stop',
        };
      },
    };

    const report = await runBenchmark(provider, {
      model: 'requested-model',
      cases: BENCHMARK_CASES.slice(0, 3),
      signal: controller.signal,
      onCaseStart,
    });

    expect(calls).toBe(1);
    expect(onCaseStart).toHaveBeenCalledTimes(1);
    expect(onCaseStart).toHaveBeenCalledWith({
      caseId: BENCHMARK_CASES[0]!.id,
      index: 1,
      total: 3,
    });
    expect(report).toMatchObject({
      cancelled: true,
      summary: {
        casesAttempted: 1,
        casesPassed: 1,
        casesFailed: 0,
        validationPassRate: 100,
      },
    });
    expect(report.results).toHaveLength(1);
  });

  it('returns a finite empty summary when the signal is already aborted', async () => {
    const controller = new AbortController();
    const onCaseStart = vi.fn();
    const provider = new FakeModelProvider({
      respond: () => {
        throw new Error('The provider should not be called.');
      },
    });
    controller.abort();

    const report = await runBenchmark(provider, {
      model: 'test-model',
      signal: controller.signal,
      onCaseStart,
    });

    expect(report.cancelled).toBe(true);
    expect(report.results).toHaveLength(0);
    expect(report.summary.validationPassRate).toBe(0);
    expect(onCaseStart).not.toHaveBeenCalled();
  });
});
