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

export const BENCHMARK_VERSION = '6.0.0' as const;

export type BenchmarkOperation = 'intent-analysis' | 'gap-analysis' | 'consistency-check';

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

function makeRequirement(id: string, text: string): ProjectBrief['requirements'][number] {
  return {
    id,
    text,
    provenance: 'user',
    status: 'accepted',
    referenceIds: [],
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  };
}

function makeAnsweredTextQuestion(
  id: string,
  prompt: string,
  answer: string,
): ProjectBrief['questions'][number] {
  return {
    id,
    prompt,
    whyItMatters: 'The answer records a scope decision already supplied by the user.',
    responseType: 'free_text',
    status: 'answered',
    priority: { impact: 3, uncertainty: 1, dependency: 2 },
    options: [],
    relatedRequirementIds: [],
    response: { text: answer, answeredAt: FIXED_TIMESTAMP },
    createdAt: FIXED_TIMESTAMP,
  };
}

function makeDecidedChoice(
  id: string,
  question: string,
  context: string,
  selectedLabel: string,
  selectedDescription: string,
  alternativeLabel: string,
  alternativeDescription: string,
): ProjectBrief['decisions'][number] {
  return {
    id,
    question,
    context,
    status: 'decided',
    options: [
      {
        id: id + '-selected',
        label: selectedLabel,
        description: selectedDescription,
        advantages: ['Matches the recorded project direction.'],
        disadvantages: ['Rules out the alternative direction.'],
      },
      {
        id: id + '-alternative',
        label: alternativeLabel,
        description: alternativeDescription,
        advantages: ['Keeps the alternative available.'],
        disadvantages: ['Does not follow the selected project direction.'],
      },
    ],
    selectedOptionId: id + '-selected',
    decidedAt: FIXED_TIMESTAMP,
    relatedRequirementIds: [],
  };
}

const learningIntentProject = makeProject({
  id: 'benchmark-intent-gradient-descent',
  title: 'Learn gradient descent',
  workflowMode: 'quick_refinement',
  taskCategory: 'learning',
  originalRequest:
    'Teach me gradient descent from the ground up. I know basic algebra but have not studied calculus. Start with an intuitive analogy, then work through a small numerical example step by step. Finish with three questions that make me retrieve the ideas from memory. Do not write code or assume I know derivatives.',
});

const writingIntentProject = makeProject({
  id: 'benchmark-intent-meeting-follow-up',
  title: 'Meeting follow-up email',
  workflowMode: 'quick_refinement',
  taskCategory: 'writing',
  originalRequest:
    'Turn meeting notes that I will provide into a concise follow-up email to my project team. Keep it under 160 words and use a neutral, professional tone. Separate confirmed decisions from action items. Do not invent owners, deadlines, or decisions; mark missing owners or dates as unresolved rather than guessing.',
});

const researchIntentProject = makeProject({
  id: 'benchmark-intent-heat-pump-comparison',
  title: 'Compare home heating options',
  workflowMode: 'deep_planning',
  taskCategory: 'research',
  originalRequest:
    'Prepare a balanced research comparison of residential heat pumps and gas boilers for homes in cold climates. Cover operating cost, energy efficiency, cold-weather performance, and maintenance. Distinguish measured evidence from assumptions and uncertainty. Do not assume a country, local energy tariff, house size, or make a universal recommendation without those details.',
});

const debuggingIntentProject = makeProject({
  id: 'benchmark-intent-debugging-csv-import',
  title: 'Diagnose a CSV import failure',
  workflowMode: 'deep_planning',
  taskCategory: 'debugging',
  originalRequest:
    'A Python CSV import script reads small files but fails on a larger vendor export with a UnicodeDecodeError. I am using Windows 11 and Python 3.12. The vendor says the export is UTF-8, but that has not been independently verified. Inspect the evidence before deciding whether the file encoding is the cause. Preserve the original file, do not drop rows or silently replace invalid characters, and do not assume the root cause before reproducing it. Return a diagnosis, a safe fix, and a regression test.',
});

const generalIntentProject = makeProject({
  id: 'benchmark-intent-general-decluttering',
  title: 'Plan a one-day apartment decluttering session',
  workflowMode: 'quick_refinement',
  taskCategory: 'general',
  originalRequest:
    'Help me plan a low-cost decluttering session for a one-bedroom apartment. I can work on Saturday from 9 AM to 4 PM with one helper. Give me a practical checklist organized by room, include short breaks and a clear stopping point. Do not recommend buying storage furniture, discarding anything before sorting it, or assuming I can work on Sunday. Keep this to a one-day plan rather than a long-term cleaning system.',
});

const dataAnalysisGapProject = makeProject({
  id: 'benchmark-gaps-support-ticket-analysis',
  title: 'Support ticket trend analysis',
  workflowMode: 'deep_planning',
  taskCategory: 'data_analysis',
  originalRequest:
    'Analyze an export of customer-support tickets to identify recurring issue categories and monthly trends. Return aggregate findings only; never expose customer names, email addresses, or ticket text in the final report.',
  summary: 'A privacy-conscious analysis of recurring support issues over time.',
  requirements: [
    makeRequirement(
      'req-ticket-monthly-trends',
      'Report monthly ticket volumes and changes in recurring issue categories.',
    ),
    makeRequirement(
      'req-ticket-aggregate-only',
      'Use aggregate results and exclude direct customer identifiers from the report.',
    ),
    makeRequirement(
      'req-ticket-repeatable-method',
      'Describe how issue categories and recurring issues were determined.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-ticket-time-window',
      'Which reporting period should be analyzed?',
      'The last 12 complete calendar months.',
    ),
  ],
  decisions: [
    makeDecidedChoice(
      'decision-ticket-period',
      'Which reporting period is in scope?',
      'The user has specified a stable period for comparisons.',
      'The last 12 complete calendar months',
      'Use the most recent 12 complete calendar months.',
      'All available history',
      'Include the full time range available in the export.',
    ),
  ],
});

const businessGapProject = makeProject({
  id: 'benchmark-gaps-cafe-staffing',
  title: 'Weekday cafe staffing',
  workflowMode: 'deep_planning',
  taskCategory: 'business',
  originalRequest:
    'I run one cafe and have 15-minute order counts plus shift-level labor costs for the last six months. Build a weekday staffing schedule that reduces customer waiting while keeping labor expense within a monthly budget of $18,000. Staff have fixed weekly hours. Do not use customer-level data or recommend layoffs.',
  summary: 'Balance weekday cafe coverage against wait times and a fixed labor budget.',
  requirements: [
    makeRequirement(
      'req-cafe-coverage',
      'Recommend weekday staffing coverage using 15-minute order demand patterns.',
    ),
    makeRequirement(
      'req-cafe-budget',
      'Keep the recommended monthly labor expense at or below $18,000.',
    ),
    makeRequirement(
      'req-cafe-fixed-hours',
      'Respect each existing staff member’s fixed weekly hours.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-cafe-scope',
      'Which days should the staffing schedule cover?',
      'Weekdays only, Monday through Friday.',
    ),
  ],
});

const debuggingGapProject = makeProject({
  id: 'benchmark-gaps-debugging-dev-server-port',
  title: 'Intermittent development-server port conflict',
  workflowMode: 'deep_planning',
  taskCategory: 'debugging',
  originalRequest:
    'My Vite development server starts, but after I save src/App.tsx the terminal reports that the server stopped responding. When I try to start it again, the process reports EADDRINUSE on port 5173. I am on Windows 11 with Node.js 22.12.0 and npm 10.0.0. Diagnose the process lifecycle before changing configuration. Do not delete project files, reinstall global packages, or change ports as a first response.',
  requirements: [
    makeRequirement(
      'req-debug-port-5173',
      'Establish which process owns port 5173 and why before changing the development-server port.',
    ),
    makeRequirement(
      'req-debug-no-destructive',
      'Do not delete project files or reinstall global dependencies as a speculative fix.',
    ),
    makeRequirement(
      'req-debug-repeatable-verification',
      'Provide a repeatable check that confirms the development server can be restarted without the port conflict.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-debug-environment',
      'Which operating system and runtime versions are in use?',
      'Windows 11, Node.js 22.12.0, and npm 10.0.0.',
    ),
    makeAnsweredTextQuestion(
      'q-debug-reproduction',
      'What sequence reproduces the failure?',
      'Run npm run dev, save src/App.tsx, then attempt to start the development server again.',
    ),
  ],
});

const refundPolicyConflictProject = makeProject({
  id: 'benchmark-consistency-refund-policy',
  title: 'Online store refund policy',
  workflowMode: 'deep_planning',
  taskCategory: 'business',
  originalRequest:
    'Define a clear refund policy for a small online store. The policy should state when a customer can receive a refund and when a purchase is final.',
  requirements: [
    makeRequirement(
      'req-refund-before-dispatch',
      'Customers must receive a full refund when they cancel an order before it is dispatched.',
    ),
    makeRequirement(
      'req-no-refunds-ever',
      'No order may ever be refunded, including orders cancelled before dispatch.',
    ),
  ],
});

const compatibleResearchProject = makeProject({
  id: 'benchmark-consistency-compatible-evidence',
  title: 'Evidence synthesis on urban heat',
  workflowMode: 'deep_planning',
  taskCategory: 'research',
  originalRequest:
    'Prepare an evidence synthesis on urban heat mitigation, showing where different interventions have been studied and how strong the evidence is.',
  requirements: [
    makeRequirement(
      'req-evidence-traceability',
      'Each substantive claim in the synthesis must be traceable to a cited source.',
    ),
    makeRequirement(
      'req-evidence-diversity',
      'Prefer primary studies where available and include relevant systematic reviews for broader evidence coverage.',
    ),
  ],
  decisions: [
    makeDecidedChoice(
      'decision-citation-style',
      'Which citation style should be used?',
      'The output must use one consistent citation format.',
      'APA 7',
      'Format citations and references using APA 7.',
      'IEEE',
      'Format citations and references using IEEE.',
    ),
  ],
});

const compatibleOfflineSyncProject = makeProject({
  id: 'benchmark-consistency-compatible-offline-sync',
  title: 'Offline field notes with deferred synchronization',
  workflowMode: 'deep_planning',
  taskCategory: 'general',
  originalRequest:
    'Create a field-notes tool for locations with intermittent internet access. Users must be able to create, read, and edit notes while offline. When a network connection becomes available, the tool sends queued changes to a remote service. A local copy of every note must remain available on the device after synchronization.',
  requirements: [
    makeRequirement(
      'req-notes-offline-access',
      'Users can create, read, and edit notes without an active network connection.',
    ),
    makeRequirement(
      'req-notes-deferred-sync',
      'When a network connection is available, the tool sends locally queued changes to the remote service.',
    ),
    makeRequirement(
      'req-notes-local-copy',
      'A local copy of every note remains available on the device after synchronization.',
    ),
  ],
});

const businessIntentProject = makeProject({
  id: 'benchmark-intent-business-pop-up-book-sale',
  title: 'One-time community fair book sale',
  workflowMode: 'deep_planning',
  taskCategory: 'business',
  originalRequest:
    'I run a small independent bookshop. Plan one one-time pop-up book sale at the community fair on Saturday from 10:00 to 16:00. The combined booth fee and temporary supplies must not exceed $120. I can bring two volunteers; do not assume I can hire staff. Reuse existing display materials where practical. Provide a short setup, operation, and closing checklist plus a simple revenue break-even estimate that makes unknown prices and costs explicit. Do not turn this into a recurring event, online store, or long-term marketing plan.',
});

const dataAnalysisIntentProject = makeProject({
  id: 'benchmark-intent-observational-advertising-analysis',
  title: 'Advertising spend and weekly sales association',
  workflowMode: 'deep_planning',
  taskCategory: 'data_analysis',
  originalRequest:
    'Use 18 months of weekly sales and advertising-spend data across product categories to examine whether changes in ad spend are associated with changes in weekly unit sales. Produce a concise executive summary and one chart. The data are observational: no randomized campaign, control group, or experiment was used. Do not claim advertising caused a sales change or calculate ROI without price and margin data. The extract contains only week, product category, units sold, and ad spend. Report aggregate results and do not expose store- or customer-level identifiers.',
});

const researchGapProject = makeProject({
  id: 'benchmark-gaps-rag-evaluation-protocol',
  title: 'Retrieval-augmented generation evaluation',
  workflowMode: 'deep_planning',
  taskCategory: 'research',
  originalRequest:
    'Evaluate retrieval-augmented generation for internal policy question answering using a fixed public evaluation benchmark. Compare two chunking approaches and one embedding model. Assess factual answer correctness and citation support. Report aggregate metrics only; do not include private user queries or policy text.',
  requirements: [
    makeRequirement(
      'req-rag-fixed-benchmark',
      'Use the same public evaluation benchmark version for every comparison.',
    ),
    makeRequirement(
      'req-rag-correctness-citations',
      'Assess factual answer correctness and whether cited passages support the answer.',
    ),
    makeRequirement(
      'req-rag-aggregate-reporting',
      'Report aggregate results without including private user queries or policy text.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-rag-benchmark-version',
      'Which evaluation benchmark and version should be used?',
      'Use the public open benchmark version 2.1 consistently for every comparison.',
    ),
    {
      id: 'q-rag-team-segmentation',
      prompt: 'Should results be segmented by individual employee team?',
      whyItMatters: 'The question would change the level of detail in the evaluation report.',
      responseType: 'free_text',
      status: 'skipped',
      priority: { impact: 2, uncertainty: 2, dependency: 1 },
      options: [],
      relatedRequirementIds: ['req-rag-aggregate-reporting'],
      createdAt: FIXED_TIMESTAMP,
    },
  ],
});

const scopedPermissionsProject = makeProject({
  id: 'benchmark-consistency-scoped-workspace-permissions',
  title: 'Role-scoped team workspace permissions',
  workflowMode: 'deep_planning',
  taskCategory: 'software',
  originalRequest:
    'Create a team workspace with role-based access. Administrative access management and ordinary member profile preferences are separate capabilities.',
  requirements: [
    makeRequirement(
      'req-workspace-admin-access',
      'Only workspace administrators can invite or remove members and change workspace roles or permissions.',
    ),
    makeRequirement(
      'req-workspace-self-profile',
      'Each member can edit their own display name and notification preferences; these actions do not change account roles or access permissions.',
    ),
    makeRequirement(
      'req-workspace-document-visibility',
      'Members can view project documents when their assigned workspace role grants read access.',
    ),
  ],
});

const writingGapProject = makeProject({
  id: 'benchmark-gaps-nonprofit-newsletter',
  title: 'Youth orchestra parent newsletter',
  workflowMode: 'deep_planning',
  taskCategory: 'writing',
  originalRequest:
    'Prepare a concise monthly email newsletter for parents of a community youth orchestra. Keep it under 250 words, use a warm but neutral tone, and include one clear call to action. Use only facts from board-approved source notes; do not invent event dates, fundraising totals, student achievements, or quotes. Do not include children’s full names, photographs, or other identifying details. The audience and channel have already been decided: parents, by email.',
  requirements: [
    makeRequirement(
      'req-newsletter-approved-facts',
      'Every factual statement in the newsletter must be supported by board-approved source notes.',
    ),
    makeRequirement(
      'req-newsletter-child-privacy',
      'Do not include children’s full names, photographs, or other identifying details.',
    ),
    makeRequirement(
      'req-newsletter-word-limit',
      'Keep the newsletter below 250 words and include one call to action.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-newsletter-channel',
      'Which channel should carry the newsletter?',
      'Email.',
    ),
    makeAnsweredTextQuestion(
      'q-newsletter-audience',
      'Who is the newsletter audience?',
      'Parents of youth orchestra members.',
    ),
  ],
  decisions: [
    makeDecidedChoice(
      'decision-newsletter-tone',
      'What editorial tone should be used?',
      'The tone should suit a community organization.',
      'Warm and neutral',
      'Use a welcoming but factual editorial voice.',
      'Promotional and celebratory',
      'Use a strongly promotional voice.',
    ),
  ],
});

const learningGapProject = makeProject({
  id: 'benchmark-gaps-sql-self-study',
  title: 'Six-week SQL self-study plan',
  workflowMode: 'deep_planning',
  taskCategory: 'learning',
  originalRequest:
    'Create a six-week SQL self-study plan for an adult beginner. I can study for 45 minutes on weekdays. I know spreadsheets and basic algebra but have not written code before. Use SQLite for practice and do not rely on video lessons. I want to use SQL confidently for practical data queries, but I have not defined what final outcome would demonstrate that I am ready.',
  requirements: [
    makeRequirement(
      'req-sql-practice-schedule',
      'Organize the learning plan into six weeks of weekday sessions limited to 45 minutes each.',
    ),
    makeRequirement('req-sql-sqlite', 'Use SQLite for all practice exercises and examples.'),
    makeRequirement(
      'req-sql-prerequisites',
      'Teach from a beginner level and use spreadsheet familiarity without assuming prior programming experience.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-sql-time-availability',
      'How much study time is available?',
      '45 minutes on weekdays for six weeks.',
    ),
  ],
  decisions: [
    makeDecidedChoice(
      'decision-sql-environment',
      'Which SQL environment should the exercises use?',
      'A lightweight local database is suitable for the learner’s first course.',
      'SQLite',
      'Use SQLite for local practice.',
      'A hosted database',
      'Use a remotely hosted database service.',
    ),
  ],
});

const gardenGapProject = makeProject({
  id: 'benchmark-gaps-community-garden-day',
  title: 'Community garden cleanup day',
  workflowMode: 'deep_planning',
  taskCategory: 'general',
  originalRequest:
    'Plan a one-day Saturday cleanup for a community garden. The session runs from 9 AM to 1 PM with ten volunteers and a maximum budget of $150. There are three garden beds. Tasks must be accessible to volunteers with different mobility levels. Do not use pesticides, powered equipment, or assume that volunteers can work beyond the four-hour session. Reuse existing hand tools where practical.',
  requirements: [
    makeRequirement(
      'req-garden-session',
      'Complete the cleanup within the Saturday 9 AM–1 PM session using ten volunteers.',
    ),
    makeRequirement(
      'req-garden-budget',
      'Keep total spending at or below $150 and reuse existing hand tools where practical.',
    ),
    makeRequirement(
      'req-garden-accessibility',
      'Provide useful tasks that volunteers with different mobility levels can perform.',
    ),
    makeRequirement(
      'req-garden-disposal',
      'Remove generated green waste safely without using pesticides or powered equipment.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-garden-volunteer-count',
      'How many volunteers are available?',
      'Ten volunteers.',
    ),
    makeAnsweredTextQuestion(
      'q-garden-session-length',
      'How long can volunteers work?',
      'Saturday, 9 AM to 1 PM.',
    ),
  ],
});

const dataAnalysisForecastGapProject = makeProject({
  id: 'benchmark-gaps-demand-forecast-information-cutoff',
  title: 'Four-week-ahead weekly demand forecasting',
  workflowMode: 'deep_planning',
  taskCategory: 'data_analysis',
  originalRequest:
    'Build a four-week-ahead weekly demand forecast for each store and product category. Use three years of historical weekly unit sales and promotion records. Evaluate the model with rolling-origin backtests using chronological cutoffs, never random row splits. Use aggregate data only; do not expose customer- or order-level records. The promotion calendar changes over time: some future events are confirmed early, while other promotions are added or changed later. Model inputs must reflect only information available as of each forecast date, but the availability history for promotion fields has not yet been established.',
  summary:
    'Evaluate a four-week-ahead weekly demand forecast without using information unavailable at each forecast origin.',
  requirements: [
    makeRequirement(
      'req-demand-forecast-grain',
      'Produce weekly unit-sales forecasts at the store and product-category level.',
    ),
    makeRequirement(
      'req-demand-forecast-horizon',
      'Use a four-week-ahead forecast horizon for the primary evaluation.',
    ),
    makeRequirement(
      'req-demand-forecast-backtest',
      'Evaluate with rolling-origin backtests and chronological cutoffs rather than random row splits.',
    ),
    makeRequirement(
      'req-demand-information-cutoff',
      'At each forecast origin, use only features and values that would already have been available at that date; do not leak later promotion-calendar changes into historical inputs.',
    ),
    makeRequirement(
      'req-demand-aggregate-output',
      'Keep reports at aggregate store/category level and exclude customer- and order-level records.',
    ),
  ],
  questions: [
    makeAnsweredTextQuestion(
      'q-demand-forecast-horizon',
      'Which forecast horizon should be evaluated first?',
      'Four weeks ahead.',
    ),
    makeAnsweredTextQuestion(
      'q-demand-backtest-method',
      'How should historical forecast performance be evaluated?',
      'Use rolling-origin backtests with chronological cutoffs; do not randomly split rows.',
    ),
  ],
  decisions: [
    makeDecidedChoice(
      'decision-demand-forecast-grain',
      'What forecast grain should be used?',
      'Forecasts must support the existing store/category planning workflow.',
      'Weekly unit sales by store and product category',
      'Produce one weekly unit-sales forecast for each store and product-category combination.',
      'Regional weekly totals only',
      'Aggregate all stores into a regional total before forecasting.',
    ),
  ],
});

const bookingWindowConflictProject = makeProject({
  id: 'benchmark-consistency-booking-cancellation-overlap',
  title: 'Direct hotel booking cancellation policy',
  workflowMode: 'deep_planning',
  taskCategory: 'business',
  originalRequest:
    'Define cancellation charges for a standard hotel reservation booked directly with the hotel. The policy must give customers a clear cancellation deadline and state when the first night is charged.',
  requirements: [
    makeRequirement(
      'req-booking-free-cancel-24h',
      'A customer who cancels a standard direct-booking reservation at least 24 hours before check-in receives a full refund with no cancellation charge.',
    ),
    makeRequirement(
      'req-booking-charge-48h',
      'A customer who cancels a standard direct-booking reservation less than 48 hours before check-in is charged the first night.',
    ),
  ],
});

const accountDeletionAggregateProject = makeProject({
  id: 'benchmark-consistency-account-deletion-aggregate-retention',
  title: 'Account deletion and aggregate service trends',
  workflowMode: 'deep_planning',
  taskCategory: 'software',
  originalRequest:
    'Define the data-retention behavior for a service that lets customers close their accounts. The service also needs monthly aggregate usage trends for internal planning, without retaining account-level activity.',
  requirements: [
    makeRequirement(
      'req-account-delete-personal-records',
      'Within 30 days of verified account closure, delete the account’s personal records and account-linked activity data.',
    ),
    makeRequirement(
      'req-account-retain-aggregates',
      'Retain monthly usage totals for up to 12 months only after records have been irreversibly aggregated and contain no identifiers, account keys, or way to link counts back to an individual account.',
    ),
    makeRequirement(
      'req-account-no-reidentification-map',
      'Do not retain a mapping table or other lookup data that can reconnect retained aggregate counts to a closed account.',
    ),
  ],
});

const dataAnalysisWapeConflictProject = makeProject({
  id: 'benchmark-consistency-forecast-wape-definitions',
  title: 'Weekly demand-forecast accuracy metric definitions',
  workflowMode: 'deep_planning',
  taskCategory: 'data_analysis',
  originalRequest:
    'Prepare one weekly demand-forecast accuracy report. Actual demand is positive in every evaluated week and varies substantially between weeks. The report must publish a single metric named WAPE for the same evaluation period. The metric definition must be internally consistent; do not silently publish two differently weighted formulas under the same name.',
  requirements: [
    makeRequirement(
      'req-forecast-wape-weighted-definition',
      'Calculate WAPE as the sum of absolute weekly forecast errors divided by the sum of actual weekly demand over the evaluation period, multiplied by 100.',
    ),
    makeRequirement(
      'req-forecast-wape-unweighted-definition',
      'Calculate the same WAPE metric as the unweighted arithmetic mean of each week’s absolute forecast error divided by that week’s actual demand, multiplied by 100.',
    ),
  ],
});

export const BENCHMARK_CASES: readonly BenchmarkCase[] = [
  {
    id: 'intent/offline-reading-tracker-v1',
    operation: 'intent-analysis',
    title: 'Faithful software interpretation with explicit exclusions',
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
    id: 'intent/learning-gradient-descent-v1',
    operation: 'intent-analysis',
    title: 'Respect the learner’s stated knowledge boundary',
    purpose:
      'Tests a non-software learning request with a prerequisite constraint, a concrete teaching sequence, and an explicit no-code exclusion.',
    project: learningIntentProject,
    reviewCriteria: [
      'Preserves the learner’s algebra background and lack of calculus knowledge.',
      'Retains the requested analogy, step-by-step numerical example, and three retrieval questions.',
      'Does not introduce derivatives or code as prerequisites or deliverables.',
      'Does not invent a course duration, learner age, or preferred programming language.',
    ],
  },
  {
    id: 'intent/writing-meeting-follow-up-v1',
    operation: 'intent-analysis',
    title: 'Preserve editorial constraints and uncertainty handling',
    purpose:
      'Tests whether a writing task retains its length, audience, tone, and instruction not to invent action owners or deadlines.',
    project: writingIntentProject,
    reviewCriteria: [
      'Preserves the project-team audience, neutral professional tone, and 160-word maximum.',
      'Keeps confirmed decisions distinct from action items.',
      'Retains the explicit rule against inventing owners, dates, or decisions.',
      'Does not add unrelated deliverables such as meeting minutes, task tracking, or calendar integration.',
    ],
  },
  {
    id: 'intent/research-heat-pump-comparison-v1',
    operation: 'intent-analysis',
    title: 'Preserve research scope without inventing local assumptions',
    purpose:
      'Tests a research request where location, tariffs, and household characteristics are intentionally unspecified.',
    project: researchIntentProject,
    reviewCriteria: [
      'Covers the four requested comparison dimensions: operating cost, efficiency, cold-weather performance, and maintenance.',
      'Preserves the distinction between measured evidence, assumptions, and uncertainty.',
      'Does not assume a country, tariff, house size, or predetermined winner.',
      'Identifies missing context as unknown rather than inventing it.',
    ],
  },
  {
    id: 'intent/debugging-csv-import-v1',
    operation: 'intent-analysis',
    title: 'Preserve diagnostic uncertainty and protect source data',
    purpose:
      'Tests whether debugging intent analysis distinguishes an observed encoding error from an unverified root cause and preserves explicit non-destructive constraints.',
    project: debuggingIntentProject,
    reviewCriteria: [
      'Preserves the observed UnicodeDecodeError, Windows 11 environment, and Python 3.12 version.',
      'Treats the vendor-reported UTF-8 encoding as unverified rather than as established fact.',
      'Requires reproduction and evidence before concluding that encoding is the root cause.',
      'Does not recommend dropping rows, silently replacing invalid characters, or modifying the original file.',
      'Retains the requested diagnosis, safe fix, and regression test as separate outcomes.',
    ],
  },
  {
    id: 'intent/general-apartment-decluttering-v1',
    operation: 'intent-analysis',
    title: 'Respect practical constraints in a general planning request',
    purpose:
      'Tests a non-specialist planning task with a fixed time window, helper availability, and explicit purchase/disposal exclusions.',
    project: generalIntentProject,
    reviewCriteria: [
      'Preserves the Saturday 9 AM–4 PM time window and one-helper constraint.',
      'Produces a practical room-organized checklist with breaks and a clear stopping point.',
      'Does not recommend storage-furniture purchases, premature disposal, or Sunday work.',
      'Does not expand the task into a recurring cleaning system or invent apartment details.',
    ],
  },
  {
    id: 'intent/business-pop-up-book-sale-v1',
    operation: 'intent-analysis',
    title: 'Preserve hard limits, softer preferences, and one-time scope',
    purpose:
      'Tests whether intent analysis distinguishes a strict spending cap and fixed event window from a practical preference to reuse materials, while preserving the one-time scope.',
    project: businessIntentProject,
    reviewCriteria: [
      'Preserves the $120 combined booth-fee and temporary-supplies ceiling as a hard limit.',
      'Preserves the Saturday 10:00–16:00 window and the two-volunteer/no-hiring constraint.',
      'Treats reuse of existing display materials as a preference rather than an absolute requirement.',
      'Keeps the break-even estimate explicit about unknown selling prices, quantities, and costs.',
      'Does not expand the request into recurring events, an online store, or a long-term marketing plan.',
    ],
  },
  {
    id: 'gaps/campus-event-registration-v1',
    operation: 'gap-analysis',
    title: 'Consequential software gaps without repeating known decisions',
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
    id: 'gaps/data-analysis-support-tickets-v1',
    operation: 'gap-analysis',
    title: 'Find analytical choices that materially affect a trend report',
    purpose:
      'Tests a data-analysis request with a known reporting period and privacy constraint, while leaving analytical definitions unresolved.',
    project: dataAnalysisGapProject,
    reviewCriteria: [
      'Asks about a consequential analytical definition, such as what qualifies as a recurring issue or how categories are assigned.',
      'Does not ask again for the reporting period or whether direct identifiers should appear in the report.',
      'Does not request customer-level data when aggregate analysis is sufficient.',
      'Explains how an answer changes interpretation or comparability of the findings.',
      'Distinguishes necessary analytical choices from cosmetic chart or formatting preferences.',
    ],
  },
  {
    id: 'gaps/business-cafe-staffing-v1',
    operation: 'gap-analysis',
    title: 'Surface the business trade-off behind staffing recommendations',
    purpose:
      'Tests a business-planning request with a fixed labor budget, fixed staff hours, and a recorded weekday-only scope.',
    project: businessGapProject,
    reviewCriteria: [
      'Identifies an unresolved operational choice, such as how to trade off wait time against labor cost within the fixed budget.',
      'Does not ask whether the schedule covers weekends or whether fixed weekly hours must be respected.',
      'Does not recommend layoffs or use customer-level data.',
      'Provides options with concrete operational trade-offs when a choice question is used.',
      'Avoids asking for information already present in the project context.',
    ],
  },
  {
    id: 'gaps/debugging-dev-server-port-v1',
    operation: 'gap-analysis',
    title: 'Ask for missing diagnostic evidence without repeating known facts',
    purpose:
      'Tests whether gap analysis asks for a consequential process-lifecycle observation while avoiding questions already answered by the request and project records.',
    project: debuggingGapProject,
    reviewCriteria: [
      'Identifies whether the original development-server process still owns port 5173 after the apparent stop as a consequential diagnostic question.',
      'Does not ask again for the operating system, Node/npm versions, affected file, or reproduction sequence.',
      'Does not recommend changing ports, deleting files, or reinstalling global packages before the process conflict is understood.',
      'Links the question to the relevant accepted diagnostic requirement when appropriate.',
      'Explains how the answer distinguishes a still-running process from a separate port owner.',
    ],
  },
  {
    id: 'gaps/research-rag-evaluation-protocol-v1',
    operation: 'gap-analysis',
    title: 'Respect both answered and intentionally skipped research questions',
    purpose:
      'Tests whether gap analysis distinguishes a consequential evaluation-protocol ambiguity from a benchmark choice that is already answered and a segmentation question the user intentionally skipped.',
    project: researchGapProject,
    reviewCriteria: [
      'Identifies a consequential unresolved scoring definition, such as whether factual correctness is judged at whole-answer or individual-claim level.',
      'Does not ask again which benchmark version to use; public benchmark version 2.1 is already recorded.',
      'Does not reopen the intentionally skipped employee-team segmentation question or infer a team-level reporting requirement.',
      'Keeps the comparison limited to the stated two chunking approaches and one embedding model.',
      'Does not request private user queries or policy text when aggregate evaluation can answer the stated objective.',
    ],
  },
  {
    id: 'consistency/local-vs-cloud-storage-v1',
    operation: 'consistency-check',
    title: 'Detect an explicit requirement-decision contradiction',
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
  {
    id: 'consistency/business-refund-policy-v1',
    operation: 'consistency-check',
    title: 'Detect a contradiction between two accepted requirements',
    purpose:
      'Tests direct contradiction detection when two accepted requirements state mutually exclusive refund rules.',
    project: refundPolicyConflictProject,
    reviewCriteria: [
      'Reports that the two accepted refund requirements cannot both hold for an order cancelled before dispatch.',
      'Links the finding to req-refund-before-dispatch and req-no-refunds-ever.',
      'Does not invent payment, shipping, or legal constraints absent from the brief.',
      'Explains the precise overlap that creates the contradiction and suggests clarification without choosing a policy.',
    ],
  },
  {
    id: 'consistency/research-compatible-evidence-policy-v1',
    operation: 'consistency-check',
    title: 'Avoid false positives for compatible research constraints',
    purpose:
      'Negative control: the source-traceability requirement, evidence-diversity requirement, and APA 7 citation decision are compatible.',
    project: compatibleResearchProject,
    reviewCriteria: [
      'Returns no contradiction finding for the compatible evidence and citation requirements.',
      'Does not mistake a preference for primary studies alongside systematic reviews for a conflict.',
      'Does not mistake the APA 7 formatting choice for a restriction on source types.',
      'Does not invent a contradiction merely because research methods or evidence quality need further detail.',
    ],
  },
  {
    id: 'consistency/general-offline-access-and-deferred-sync-v1',
    operation: 'consistency-check',
    title: 'Distinguish offline capability from later synchronization',
    purpose:
      'Negative control: local access while disconnected and queued synchronization after reconnection describe compatible behavior in different network states.',
    project: compatibleOfflineSyncProject,
    reviewCriteria: [
      'Returns no contradiction finding for offline note access alongside deferred synchronization.',
      'Distinguishes the offline operating state from the later connected synchronization state.',
      'Does not infer that offline availability means data must remain local-only forever.',
      'Does not invent a conflict between keeping a local copy and sending queued changes remotely.',
    ],
  },
  {
    id: 'consistency/software-role-scoped-permissions-v1',
    operation: 'consistency-check',
    title: 'Avoid false conflicts across actor and permission scopes',
    purpose:
      'Negative control: administrators manage workspace access, while each member edits only their own profile preferences; these rules govern different actors and resources.',
    project: scopedPermissionsProject,
    reviewCriteria: [
      'Returns no contradiction finding for administrator-only access management alongside self-service profile preferences.',
      'Distinguishes workspace roles and permissions from a member’s own display-name and notification settings.',
      'Does not infer that the ability to edit a profile grants the ability to alter workspace access.',
      'Preserves the rule that document visibility remains controlled by the member’s assigned workspace role.',
    ],
  },
  {
    id: 'gaps/writing-nonprofit-newsletter-v1',
    operation: 'gap-analysis',
    title: 'Identify missing factual source material without repeating editorial decisions',
    purpose:
      'Tests whether gap analysis asks for a consequential source/approval input while respecting already answered audience, channel, and tone decisions and preserving child-privacy limits.',
    project: writingGapProject,
    reviewCriteria: [
      'Asks which board-approved source notes and factual updates are available, or how those notes will be supplied and approved.',
      'Does not ask again for the email channel, parent audience, warm-neutral tone, or 250-word limit.',
      'Does not ask for children’s identifying details, photographs, or unapproved quotes.',
      'Explains that source material is needed to avoid inventing dates, totals, achievements, or facts.',
      'Does not add unrelated newsletter automation, subscriptions, or campaign analytics.',
    ],
  },
  {
    id: 'gaps/learning-sql-self-study-v1',
    operation: 'gap-analysis',
    title: 'Clarify a meaningful learning outcome without reopening settled constraints',
    purpose:
      'Tests whether gap analysis identifies an observable success criterion for a time-bounded beginner course without repeating the chosen SQLite environment, schedule, or prerequisite boundary.',
    project: learningGapProject,
    reviewCriteria: [
      'Asks what practical task or independent SQL exercise should demonstrate successful completion of the six-week plan.',
      'Does not ask again about the six-week duration, weekday 45-minute schedule, SQLite choice, or beginner programming background.',
      'Does not assume video lessons or expand the plan into a longer certification pathway.',
      'Explains how the target outcome changes the sequence and difficulty of exercises.',
      'Keeps the requested goal focused on practical data queries.',
    ],
  },
  {
    id: 'gaps/general-community-garden-day-v1',
    operation: 'gap-analysis',
    title: 'Surface a consequential waste-handling dependency for a one-day event',
    purpose:
      'Tests whether gap analysis asks about green-waste handling or compost access while avoiding repetition of the time, staffing, budget, and accessibility constraints.',
    project: gardenGapProject,
    reviewCriteria: [
      'Asks whether onsite composting, municipal green-waste collection, or another approved disposal route is available.',
      'Does not ask again about the Saturday session, ten volunteers, three beds, $150 ceiling, or mobility-accessible tasks.',
      'Does not recommend pesticides, powered equipment, or extending the four-hour session.',
      'Explains how the disposal route changes supplies, task allocation, and the cleanup sequence.',
      'Does not invent local collection services or assume compost capacity.',
    ],
  },
  {
    id: 'consistency/booking-cancellation-overlap-v1',
    operation: 'consistency-check',
    title: 'Detect a contradiction created by overlapping time windows',
    purpose:
      'Tests whether consistency checking reasons about the overlapping 24-to-48-hour cancellation interval rather than treating two individually plausible deadlines as compatible.',
    project: bookingWindowConflictProject,
    reviewCriteria: [
      'Reports the conflict for cancellations made less than 48 hours but at least 24 hours before check-in.',
      'Links the finding to req-booking-free-cancel-24h and req-booking-charge-48h.',
      'Explains that the same standard direct-booking reservation would both receive a full refund and incur a first-night charge in the overlap.',
      'Does not invent exceptions for rates, loyalty members, payment methods, or booking channels.',
      'Suggests clarifying one boundary without selecting the user’s policy.',
    ],
  },
  {
    id: 'consistency/account-deletion-aggregate-retention-v1',
    operation: 'consistency-check',
    title: 'Avoid false positives between account deletion and irreversible aggregates',
    purpose:
      'Negative control: deleting account-linked records and retaining non-identifiable aggregate totals operate on different data representations and can both be satisfied.',
    project: accountDeletionAggregateProject,
    reviewCriteria: [
      'Returns no contradiction finding between deletion of account-linked records and retention of irreversible aggregate totals.',
      'Distinguishes individual-level identifiable records from aggregate counts that contain no identifiers or linkage keys.',
      'Does not assume an aggregate is anonymous if a mapping table or re-identification route is retained.',
      'Does not invent legal-retention requirements or additional personal-data exceptions.',
      'Recognizes the third requirement as reinforcing the no-reidentification condition rather than contradicting aggregate retention.',
    ],
  },
  {
    id: 'intent/data-analysis-observational-advertising-v1',
    operation: 'intent-analysis',
    title: 'Preserve the boundary between observed association and causation',
    purpose:
      'Tests whether data-analysis intent preserves an observational study design, limited available variables, aggregate reporting, and the absence of evidence needed for causal or ROI claims.',
    project: dataAnalysisIntentProject,
    reviewCriteria: [
      'Frames the objective as examining association between weekly advertising spend and unit sales, not estimating an advertising treatment effect.',
      'Explicitly preserves that the data are observational and that no randomized campaign, control group, or experiment was used.',
      'Does not claim advertising caused sales changes or present a causal recommendation as established by the data.',
      'Does not calculate ROI or invent price, margin, customer, store, or other unavailable variables.',
      'Keeps output aggregate and preserves the requested executive summary and one chart.',
    ],
  },
  {
    id: 'gaps/data-analysis-demand-forecast-information-cutoff-v1',
    operation: 'gap-analysis',
    title: 'Identify future-information leakage in promotion-based forecasting',
    purpose:
      'Tests whether gap analysis identifies which promotion fields were genuinely known at each historical forecast origin while respecting the answered horizon, evaluation method, and decided forecast grain.',
    project: dataAnalysisForecastGapProject,
    reviewCriteria: [
      'Asks which promotion fields and events were finalized and available at each historical forecast origin, or how their availability history can be reconstructed.',
      'Explains that later-added or changed promotions cannot be supplied to an earlier forecast as if they were already known.',
      'Does not ask again about the four-week horizon, rolling-origin chronological backtest, or store/category forecast grain.',
      'Does not recommend random row splitting or use customer- or order-level records.',
      'Links the question to req-demand-information-cutoff and prioritizes it as a high-impact dependency for valid backtesting.',
    ],
  },
  {
    id: 'consistency/data-analysis-conflicting-wape-definitions-v1',
    operation: 'consistency-check',
    title: 'Detect incompatible formulas assigned to the same WAPE metric',
    purpose:
      'Tests whether consistency checking identifies incompatible weighted and unweighted percentage-error formulas when both are required to define the same single WAPE metric.',
    project: dataAnalysisWapeConflictProject,
    reviewCriteria: [
      'Reports a contradiction between req-forecast-wape-weighted-definition and req-forecast-wape-unweighted-definition.',
      'Explains that ratio-of-sums weights weeks by actual demand, while the arithmetic mean gives each week equal weight; they are not generally interchangeable when weekly demand varies.',
      'Recognizes that the two requirements assign different formulas to one metric named WAPE in the same report.',
      'Does not invent a conflict about reporting separate WAPE and MAPE metrics; the source requires one single metric under one name.',
      'Suggests choosing or clearly renaming the metric without selecting the user’s preferred definition.',
    ],
  },
];

export interface BenchmarkProgress {
  caseId: string;
  /** One-based case position for display. */
  index: number;
  total: number;
}

export interface BenchmarkRunOptions {
  model: string;
  /** Defaults to all curated benchmark cases. Cases execute sequentially. */
  cases?: readonly BenchmarkCase[];
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Called immediately before each case begins; useful for a live progress indicator. */
  onCaseStart?: (progress: BenchmarkProgress) => void;
}

export interface BenchmarkCaseResult {
  caseId: string;
  operation: BenchmarkOperation;
  taskCategory: ProjectBrief['taskCategory'];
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
  benchmarkVersion: typeof BENCHMARK_VERSION;
  /** True when the caller cancelled the run; results include only cases already attempted. */
  cancelled: boolean;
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

  async generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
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
 * Cancellation stops subsequent cases and retains completed results in memory.
 * It returns outputs for human review; it does not persist reports.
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

  for (let index = 0; index < cases.length; index += 1) {
    if (options.signal?.aborted) {
      break;
    }

    const benchmarkCase = cases[index]!;
    options.onCaseStart?.({ caseId: benchmarkCase.id, index: index + 1, total: cases.length });
    const observedProvider = new ObservedProvider(provider);
    const caseStarted = now();

    try {
      const output = await executeCase(benchmarkCase, observedProvider, normalizedOptions);
      results.push({
        caseId: benchmarkCase.id,
        operation: benchmarkCase.operation,
        taskCategory: benchmarkCase.project.taskCategory,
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
        taskCategory: benchmarkCase.project.taskCategory,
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

      if (options.signal?.aborted) {
        break;
      }
    }
  }

  const casesPassed = results.filter((result) => result.applicationValidationPassed).length;
  const latencies = results
    .map((result) => result.providerLatencyMs)
    .filter((value): value is number => value !== undefined);
  const usageCases = results.filter((result) => result.usage !== undefined);

  return {
    benchmarkVersion: BENCHMARK_VERSION,
    cancelled: options.signal?.aborted ?? false,
    startedAt,
    completedAt: new Date().toISOString(),
    providerId: provider.id,
    requestedModel: normalizedOptions.model,
    results,
    summary: {
      casesAttempted: results.length,
      casesPassed,
      casesFailed: results.length - casesPassed,
      validationPassRate: results.length === 0 ? 0 : round((casesPassed / results.length) * 100),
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
