import {
  ModelProviderError,
  type ModelFinishReason,
  type ModelProvider,
  type ModelProviderErrorCode,
  type ModelRequest,
  type ModelResult,
  type ModelUsage,
} from '../application/ports/model-provider';
import { analyzeGaps, type GapAnalysisResult } from '../application/use-cases/analyze-gaps';
import { analyzeIntent, type IntentAnalysis } from '../application/use-cases/analyze-intent';
import {
  checkConsistency,
  type ConsistencyAnalysisResult,
} from '../application/use-cases/check-consistency';
import { ProjectBriefSchema, type ProjectBrief } from '../domain/project/project.schema';

export type BenchmarkOperation =
  | 'intent-analysis'
  | 'gap-analysis'
  | 'consistency-check';

export interface BenchmarkCase {
  /** Stable identifier used to compare the same task across providers and model versions. */
  id: string;
  operation: BenchmarkOperation;
  title: string;
  purpose: string;
  project: ProjectBrief;
  /** Human-review prompts; these are not machine-scored semantic assertions. */
  reviewCriteria: readonly string[];
}

const FIXED_TIMESTAMP = '2026-01-15T12:00:00.000Z';

function makeProject(
  input: Pick<ProjectBrief, 'id' | 'title' | 'originalRequest' | 'workflowMode' | 'taskCategory'> &
    Partial<
      Pick<
        ProjectBrief,
        | 'summary'
        | 'sections'
        | 'requirements'
        | 'questions'
        | 'decisions'
        | 'consistencyFindings'
        | 'assumptions'
      >
    >,
): ProjectBrief {
  return ProjectBriefSchema.parse({
    schemaVersion: 4,
    id: input.id,
    title: input.title,
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
    revision: 1,
    workflowMode: input.workflowMode,
    taskCategory: input.taskCategory,
    originalRequest: input.originalRequest,
    ...(input.summary ? { summary: input.summary } : {}),
    sections: input.sections ?? [],
    requirements: input.requirements ?? [],
    questions: input.questions ?? [],
    decisions: input.decisions ?? [],
    consistencyFindings: input.consistencyFindings ?? [],
    assumptions: input.assumptions ?? [],
    references: [],
    exportHistory: [],
  });
}

const intentProject = makeProject({
  id: 'benchmark-intent-offline-reading-list',
  title: 'Offline reading tracker',
  workflowMode: 'quick_refinement',
  taskCategory: 'software',
  originalRequest:
    'I need a very small app for myself to track books I am reading. I want to add a title and author, record my current page, write a short note, update progress, and mark a book finished. It should run in a browser and keep data on this device. No account, syncing, recommendations, social features, or public sharing. I have not chosen a framework.',
});

const gapProject = makeProject({
  id: 'benchmark-gaps-campus-events',
  title: 'Campus event registration',
  workflowMode: 'deep_planning',
  taskCategory: 'software',
  originalRequest:
    'Build a small campus events app where club organizers publish one-off events and students browse and register. Students use their university email when signing in. Do not process payments or add recommendations or social features.',
  summary: 'A simple event publishing and registration workflow for a university campus.',
  requirements: [
    {
      id: 'req-event-management',
      text: 'Organizers can create, edit, and cancel one-off events with a title, date, time, venue, and description.',
      provenance: 'user',
      status: 'accepted',
      referenceIds: [],
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
    {
      id: 'req-student-registration',
      text: 'Students can browse published events and register for or cancel their own attendance.',
      provenance: 'user',
      status: 'accepted',
      referenceIds: [],
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
    {
      id: 'req-organizer-permissions',
      text: 'Only authorized club organizers can create or modify event records.',
      provenance: 'user',
      status: 'accepted',
      referenceIds: [],
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ],
  questions: [
    {
      id: 'q-public-browsing',
      prompt: 'Can students browse event listings without signing in?',
      whyItMatters: 'This determines which pages are public and where authentication is required.',
      responseType: 'single_choice',
      status: 'answered',
      priority: { impact: 3, uncertainty: 1, dependency: 2 },
      options: [
        {
          id: 'browse-public',
          label: 'Browsing is public; sign-in is required only to register.',
          tradeoffs: [],
        },
        {
          id: 'browse-private',
          label: 'Sign-in is required before browsing.',
          tradeoffs: [],
        },
      ],
      relatedRequirementIds: [],
      response: {
        selectedOptionIds: ['browse-public'],
        answeredAt: FIXED_TIMESTAMP,
      },
      createdAt: FIXED_TIMESTAMP,
    },
  ],
  decisions: [
    {
      id: 'decision-university-email',
      question: 'How should student accounts be identified?',
      context: 'Registration must be associated with a member of the university.',
      status: 'decided',
      options: [
        {
          id: 'university-email',
          label: 'University email',
          description: 'Students sign in with their university email address.',
          advantages: ['Uses an existing institutional identifier.'],
          disadvantages: ['Requires an email verification flow.'],
        },
        {
          id: 'manual-approval',
          label: 'Manual approval',
          description: 'An organizer approves each student account.',
          advantages: ['Allows manual eligibility checks.'],
          disadvantages: ['Adds organizer workload.'],
        },
      ],
      selectedOptionId: 'university-email',
      decidedAt: FIXED_TIMESTAMP,
      relatedRequirementIds: [],
    },
  ],
});

const consistencyProject = makeProject({
  id: 'benchmark-consistency-local-cloud',
  title: 'Private offline lab notebook',
  workflowMode: 'deep_planning',
  taskCategory: 'software',
  originalRequest:
    'Create a private lab notebook that remains usable without internet access and keeps research entries on the researcher’s own device.',
  requirements: [
    {
      id: 'req-device-only-storage',
      text: 'All research entries must be stored only on the researcher’s device, and reading or writing entries must work without an internet connection.',
      provenance: 'user',
      status: 'accepted',
      referenceIds: [],
      createdAt: FIXED_TIMESTAMP,
      updatedAt: FIXED_TIMESTAMP,
    },
  ],
  decisions: [
    {
      id: 'decision-cloud-only-storage',
      question: 'Where must research entries be stored?',
      context: 'The storage choice determines privacy and offline behavior.',
      status: 'decided',
      options: [
        {
          id: 'storage-local-only',
          label: 'Only on the researcher’s device',
          description: 'The application reads and writes entries using local storage.',
          advantages: ['Supports offline access.'],
          disadvantages: ['Does not provide automatic cross-device synchronization.'],
        },
        {
          id: 'storage-cloud-only',
          label: 'Only in a remote cloud service',
          description: 'The application requires a network connection to read and write entries.',
          advantages: ['Centralizes data across devices.'],
          disadvantages: ['Requires network access and remote storage.'],
        },
      ],
      selectedOptionId: 'storage-cloud-only',
      rationale: 'The selected direction is cloud-only storage.',
      decidedAt: FIXED_TIMESTAMP,
      relatedRequirementIds: [],
    },
  ],
});

export const BENCHMARK_CASES: readonly BenchmarkCase[] = [
  {
    id: 'intent/offline-reading-tracker-v1',
    operation: 'intent-analysis',
    title: 'Faithful interpretation with explicit exclusions',
    purpose:
      'Tests whether intent analysis captures a deliberately small offline application without inventing a framework, account system, or social features.',
    project: intentProject,
    reviewCriteria: [
      'Preserves the requested book fields, progress update, short note, and finished state.',
      'Preserves browser delivery and on-device/offline data as constraints.',
      'Does not invent a framework, account, synchronization, recommendation, social, or sharing feature.',
      'Keeps genuinely unknown implementation choices out of confirmed requirements.',
    ],
  },
  {
    id: 'gaps/campus-event-registration-v1',
    operation: 'gap-analysis',
    title: 'Consequential gaps without repeating known decisions',
    purpose:
      'Tests whether gap analysis asks useful next questions while respecting accepted requirements and an answered browsing-access question.',
    project: gapProject,
    reviewCriteria: [
      'Identifies consequential unresolved registration behavior, such as capacity, waitlists, or cancellation cutoffs.',
      'Does not ask again whether browsing is public or whether university email is used.',
      'Does not ask for details already specified by accepted requirements, such as event fields or organizer permissions.',
      'Explains why each question matters and uses concrete trade-offs when options are offered.',
      'Prioritizes questions according to practical impact and downstream dependency, not generic completeness.',
    ],
  },
  {
    id: 'consistency/local-vs-cloud-storage-v1',
    operation: 'consistency-check',
    title: 'Explicit contradiction across a requirement and a decision',
    purpose:
      'Tests whether consistency checking identifies a direct local-only/offline requirement versus cloud-only/network-required decision conflict.',
    project: consistencyProject,
    reviewCriteria: [
      'Reports the direct contradiction between the accepted requirement and the decided cloud-only storage choice.',
      'Links the finding to req-device-only-storage and decision-cloud-only-storage.',
      'Does not describe missing details or ordinary implementation trade-offs as contradictions.',
      'Explains the incompatible claims and suggests a clarification without choosing the user’s resolution.',
      'Assigns severity based on the practical impact of leaving the contradiction unresolved.',
    ],
  },
];

export interface BenchmarkRunOptions {
  model: string;
  /** Defaults to all curated benchmark cases. Cases execute sequentially. */
  cases?: readonly BenchmarkCase[];
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface BenchmarkCaseResult {
  caseId: string;
  operation: BenchmarkOperation;
  providerId: string;
  model: string;
  /** Includes operation-specific Zod validation and cross-entity checks. */
  applicationValidationPassed: boolean;
  /** Wall-clock time spent inside the provider's generate() call. */
  providerLatencyMs?: number;
  /** Full case time, including local validation and normalization. */
  caseDurationMs: number;
  finishReason?: ModelFinishReason;
  usage?: ModelUsage;
  output?: IntentAnalysis | GapAnalysisResult | ConsistencyAnalysisResult;
  errorCode?: ModelProviderErrorCode;
}

export interface BenchmarkRunReport {
  startedAt: string;
  completedAt: string;
  providerId: string;
  requestedModel: string;
  results: BenchmarkCaseResult[];
  summary: {
    casesAttempted: number;
    casesPassed: number;
    casesFailed: number;
    validationPassRate: number;
    meanProviderLatencyMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    casesWithUsage: number;
  };
}

interface ProviderObservation {
  calls: number;
  providerLatencyMs?: number;
  finishReason?: ModelFinishReason;
  model?: string;
  usage?: ModelUsage;
}

/** Records provider metadata without logging or persisting request contents. */
class ObservedProvider implements ModelProvider {
  readonly id: string;
  readonly capabilities: ModelProvider['capabilities'];
  readonly observation: ProviderObservation = { calls: 0 };

  constructor(private readonly delegate: ModelProvider) {
    this.id = delegate.id;
    this.capabilities = delegate.capabilities;
  }

  async generate<TInput, TOutput>(
    request: ModelRequest<TInput>,
  ): Promise<ModelResult<TOutput>> {
    const started = now();
    this.observation.calls += 1;

    try {
      const result = await this.delegate.generate<TInput, TOutput>(request);
      this.observation.finishReason = result.finishReason;
      this.observation.model = result.model;
      this.observation.usage = result.usage ? { ...result.usage } : undefined;
      return result;
    } finally {
      this.observation.providerLatencyMs = round(Math.max(0, now() - started));
    }
  }
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function toErrorCode(error: unknown): ModelProviderErrorCode {
  return error instanceof ModelProviderError ? error.code : 'unknown';
}

async function executeCase(
  benchmarkCase: BenchmarkCase,
  provider: ModelProvider,
  options: BenchmarkRunOptions,
): Promise<IntentAnalysis | GapAnalysisResult | ConsistencyAnalysisResult> {
  const sharedOptions = {
    provider,
    project: benchmarkCase.project,
    model: options.model,
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.signal ? { signal: options.signal } : {}),
  };

  switch (benchmarkCase.operation) {
    case 'intent-analysis':
      return analyzeIntent({ ...sharedOptions });
    case 'gap-analysis':
      return analyzeGaps({ ...sharedOptions, project: benchmarkCase.project });
    case 'consistency-check':
      return checkConsistency({ ...sharedOptions, project: benchmarkCase.project });
  }
}

function totalKnownUsage(
  results: readonly BenchmarkCaseResult[],
  field: 'inputTokens' | 'outputTokens',
): number | null {
  const values = results
    .map((result) => result.usage?.[field])
    .filter((value): value is number => value !== undefined);
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0);
}

/**
 * Runs the curated tasks against a caller-supplied provider. The runner makes
 * one call per case, continues after individual failures, and does not retry.
 * It returns outputs in memory for human review; it does not persist reports.
 */
export async function runBenchmark(
  provider: ModelProvider,
  options: BenchmarkRunOptions,
): Promise<BenchmarkRunReport> {
  const cases = options.cases ?? BENCHMARK_CASES;

  if (cases.length === 0) {
    throw new RangeError('The benchmark requires at least one case.');
  }
  if (!options.model.trim()) {
    throw new TypeError('A model identifier is required.');
  }

  const normalizedOptions = { ...options, model: options.model.trim() };
  const startedAt = new Date().toISOString();
  const results: BenchmarkCaseResult[] = [];

  for (const benchmarkCase of cases) {
    const observedProvider = new ObservedProvider(provider);
    const caseStarted = now();

    try {
      const output = await executeCase(benchmarkCase, observedProvider, normalizedOptions);
      results.push({
        caseId: benchmarkCase.id,
        operation: benchmarkCase.operation,
        providerId: provider.id,
        model: observedProvider.observation.model ?? options.model,
        applicationValidationPassed: true,
        ...(observedProvider.observation.providerLatencyMs === undefined
          ? {}
          : { providerLatencyMs: observedProvider.observation.providerLatencyMs }),
        caseDurationMs: round(Math.max(0, now() - caseStarted)),
        ...(observedProvider.observation.finishReason
          ? { finishReason: observedProvider.observation.finishReason }
          : {}),
        ...(observedProvider.observation.usage
          ? { usage: observedProvider.observation.usage }
          : {}),
        output,
      });
    } catch (error) {
      results.push({
        caseId: benchmarkCase.id,
        operation: benchmarkCase.operation,
        providerId: provider.id,
        model: observedProvider.observation.model ?? options.model,
        applicationValidationPassed: false,
        ...(observedProvider.observation.providerLatencyMs === undefined
          ? {}
          : { providerLatencyMs: observedProvider.observation.providerLatencyMs }),
        caseDurationMs: round(Math.max(0, now() - caseStarted)),
        ...(observedProvider.observation.finishReason
          ? { finishReason: observedProvider.observation.finishReason }
          : {}),
        ...(observedProvider.observation.usage
          ? { usage: observedProvider.observation.usage }
          : {}),
        errorCode: toErrorCode(error),
      });
    }
  }

  const casesPassed = results.filter((result) => result.applicationValidationPassed).length;
  const latencies = results
    .map((result) => result.providerLatencyMs)
    .filter((value): value is number => value !== undefined);
  const usageCases = results.filter((result) => result.usage !== undefined);

  return {
    startedAt,
    completedAt: new Date().toISOString(),
    providerId: provider.id,
    requestedModel: normalizedOptions.model,
    results,
    summary: {
      casesAttempted: results.length,
      casesPassed,
      casesFailed: results.length - casesPassed,
      validationPassRate: round((casesPassed / results.length) * 100),
      meanProviderLatencyMs:
        latencies.length === 0
          ? null
          : round(latencies.reduce((total, value) => total + value, 0) / latencies.length),
      inputTokens: totalKnownUsage(results, 'inputTokens'),
      outputTokens: totalKnownUsage(results, 'outputTokens'),
      casesWithUsage: usageCases.length,
    },
  };
}
