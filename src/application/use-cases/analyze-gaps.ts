import * as z from 'zod';
import {
  AssumptionStatusSchema,
  DecisionStatusSchema,
  QuestionPrioritySchema,
  QuestionResponseTypeSchema,
  QuestionStatusSchema,
  RequirementProvenanceSchema,
  RequirementStatusSchema,
  SectionStatusSchema,
  TaskCategorySchema,
  WorkflowModeSchema,
  type ProjectBrief,
} from '../../domain/project/project.schema';
import {
  areDuplicateQuestionPrompts,
  MAX_QUESTIONS_PER_GAP_ANALYSIS,
} from '../../domain/project/project.policy';
import { ModelProviderError, type ModelProvider, type ModelRequest } from '../ports/model-provider';

const requiredText = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .refine((value) => value.trim().length > 0, 'Text must not be blank.');

const GapAnalysisSectionSchema = z
  .object({
    title: requiredText(160),
    description: requiredText(2_000).optional(),
    content: z.string().max(50_000).optional(),
    status: SectionStatusSchema,
  })
  .strict();

const GapAnalysisRequirementSchema = z
  .object({
    id: z.string().min(1).max(128),
    text: requiredText(20_000),
    provenance: RequirementProvenanceSchema,
    status: RequirementStatusSchema,
  })
  .strict();

const GapAnalysisDecisionSchema = z
  .object({
    question: requiredText(2_000),
    context: requiredText(5_000),
    status: DecisionStatusSchema,
    selectedChoice: requiredText(2_000).optional(),
    rationale: requiredText(5_000).optional(),
  })
  .strict();

const GapAnalysisAssumptionSchema = z
  .object({
    statement: requiredText(5_000),
    status: AssumptionStatusSchema,
  })
  .strict();

const GapAnalysisExistingQuestionSchema = z
  .object({
    prompt: requiredText(2_000),
    status: QuestionStatusSchema,
    answerSummary: requiredText(10_000).optional(),
  })
  .strict();

/**
 * This is the deliberately scoped provider input. It excludes project IDs,
 * persistence/export metadata, references, and unrelated domain fields.
 */
export const GapAnalysisContextSchema = z
  .object({
    originalRequest: requiredText(100_000),
    summary: requiredText(5_000).optional(),
    workflowMode: WorkflowModeSchema,
    taskCategory: TaskCategorySchema,
    sections: z.array(GapAnalysisSectionSchema).max(100),
    requirements: z.array(GapAnalysisRequirementSchema).max(500),
    decisions: z.array(GapAnalysisDecisionSchema).max(300),
    assumptions: z.array(GapAnalysisAssumptionSchema).max(300),
    existingQuestions: z.array(GapAnalysisExistingQuestionSchema).max(300),
  })
  .strict();

export type GapAnalysisContext = z.infer<typeof GapAnalysisContextSchema>;

const GapAnalysisOptionCandidateSchema = z
  .object({
    label: requiredText(300),
    description: requiredText(2_000).optional(),
    tradeoffs: z.array(requiredText(1_000)).max(10),
  })
  .strict();

const GapAnalysisQuestionCandidateSchema = z
  .object({
    prompt: requiredText(2_000),
    whyItMatters: requiredText(5_000),
    responseType: QuestionResponseTypeSchema,
    priority: QuestionPrioritySchema,
    options: z.array(GapAnalysisOptionCandidateSchema).max(12),
    recommendedOptionIndex: z.number().int().min(0).max(11).optional(),
    relatedRequirementIds: z.array(z.string().min(1).max(128)).max(100),
  })
  .strict()
  .superRefine((question, context) => {
    if (new Set(question.relatedRequirementIds).size !== question.relatedRequirementIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['relatedRequirementIds'],
        message: 'A question cannot link the same requirement more than once.',
      });
    }

    if (question.responseType === 'free_text' && question.options.length > 0) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Free-text questions cannot contain selectable options.',
      });
    }

    if (question.responseType !== 'free_text' && question.options.length < 2) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Choice questions must provide at least two options.',
      });
    }

    if (
      question.recommendedOptionIndex !== undefined &&
      (question.responseType === 'free_text' ||
        question.recommendedOptionIndex >= question.options.length)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['recommendedOptionIndex'],
        message: 'The recommended option must refer to an option in this question.',
      });
    }
  });

/**
 * Version 1 returns question candidates without persisted IDs, status, or
 * timestamps. The application validates and prioritizes them; a later
 * explicit save command assigns IDs and opens them for user review.
 */
export const GapAnalysisSchema = z
  .object({
    questions: z.array(GapAnalysisQuestionCandidateSchema).max(MAX_QUESTIONS_PER_GAP_ANALYSIS),
  })
  .strict();

export type GapAnalysisQuestionCandidate = z.infer<typeof GapAnalysisQuestionCandidateSchema>;

export interface PrioritizedGapAnalysisQuestion extends GapAnalysisQuestionCandidate {
  /** Derived by application code; the model does not choose its own sort score. */
  priorityScore: number;
}

export interface GapAnalysisResult {
  questions: PrioritizedGapAnalysisQuestion[];
  /** Candidates removed because they repeat a saved or earlier candidate question. */
  duplicatesRemoved: number;
}

export const GAP_ANALYSIS_OPERATION = 'gap-analysis';
export const GAP_ANALYSIS_OPERATION_VERSION = 1;
export const GAP_ANALYSIS_TIMEOUT_MS = 180_000;

/**
 * Impact is weighted highest, dependency second, and uncertainty third.
 * Each dimension is 1..5, so the deterministic score ranges from 6 to 30.
 */
export function calculateQuestionPriorityScore(
  priority: ProjectBrief['questions'][number]['priority'],
): number {
  return priority.impact * 3 + priority.dependency * 2 + priority.uncertainty;
}

export function buildGapAnalysisContext(project: ProjectBrief): GapAnalysisContext {
  return GapAnalysisContextSchema.parse({
    originalRequest: project.originalRequest,
    ...(project.summary ? { summary: project.summary } : {}),
    workflowMode: project.workflowMode,
    taskCategory: project.taskCategory,
    sections: project.sections
      .filter((section) => section.status !== 'not_applicable')
      .map((section) => ({
        title: section.title,
        ...(section.description ? { description: section.description } : {}),
        ...(section.content !== undefined ? { content: section.content } : {}),
        status: section.status,
      })),
    requirements: project.requirements.map((requirement) => ({
      id: requirement.id,
      text: requirement.text,
      provenance: requirement.provenance,
      status: requirement.status,
    })),
    decisions: project.decisions.map((decision) => {
      const selectedOption = decision.selectedOptionId
        ? decision.options.find((option) => option.id === decision.selectedOptionId)
        : undefined;

      return {
        question: decision.question,
        context: decision.context,
        status: decision.status,
        ...(selectedOption
          ? { selectedChoice: selectedOption.label }
          : decision.customSelection
            ? { selectedChoice: decision.customSelection }
            : {}),
        ...(decision.rationale ? { rationale: decision.rationale } : {}),
      };
    }),
    assumptions: project.assumptions.map((assumption) => ({
      statement: assumption.statement,
      status: assumption.status,
    })),
    existingQuestions: project.questions.map((question) => {
      const selectedOptionLabels = (question.response?.selectedOptionIds ?? [])
        .map((optionId) => question.options.find((option) => option.id === optionId)?.label)
        .filter((label): label is string => Boolean(label));
      const answerSummary = [
        question.response?.text,
        ...(selectedOptionLabels.length > 0
          ? [`Selected options: ${selectedOptionLabels.join('; ')}`]
          : []),
      ]
        .filter(Boolean)
        .join('\n');

      return {
        prompt: question.prompt,
        status: question.status,
        ...(answerSummary ? { answerSummary } : {}),
      };
    }),
  });
}

export const GAP_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      maxItems: MAX_QUESTIONS_PER_GAP_ANALYSIS,
      items: {
        type: 'object',
        properties: {
          prompt: { type: 'string', minLength: 1, maxLength: 2_000 },
          whyItMatters: { type: 'string', minLength: 1, maxLength: 5_000 },
          responseType: {
            type: 'string',
            enum: ['single_choice', 'multiple_choice', 'free_text', 'confirmation'],
          },
          priority: {
            type: 'object',
            properties: {
              impact: { type: 'integer', minimum: 1, maximum: 5 },
              uncertainty: { type: 'integer', minimum: 1, maximum: 5 },
              dependency: { type: 'integer', minimum: 1, maximum: 5 },
            },
            required: ['impact', 'uncertainty', 'dependency'],
            additionalProperties: false,
          },
          options: {
            type: 'array',
            maxItems: 12,
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', minLength: 1, maxLength: 300 },
                description: { type: 'string', minLength: 1, maxLength: 2_000 },
                tradeoffs: {
                  type: 'array',
                  maxItems: 10,
                  items: { type: 'string', minLength: 1, maxLength: 1_000 },
                },
              },
              required: ['label', 'tradeoffs'],
              additionalProperties: false,
            },
          },
          recommendedOptionIndex: { type: 'integer', minimum: 0, maximum: 11 },
          relatedRequirementIds: {
            type: 'array',
            maxItems: 100,
            items: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
        required: [
          'prompt',
          'whyItMatters',
          'responseType',
          'priority',
          'options',
          'relatedRequirementIds',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
} as const satisfies Readonly<Record<string, unknown>>;

const GAP_ANALYSIS_SYSTEM_PROMPT = [
  'You are a careful requirements analyst performing a gap analysis.',
  'Identify only consequential information that is still missing, ambiguous, or unresolved in the supplied project context.',
  'Do not ask questions already represented by existing questions, answered questions, accepted requirements, or decided decisions.',
  'Do not repeat or paraphrase the same question in the same batch.',
  'Prefer questions whose answers materially change requirements, architecture, constraints, scope, or acceptance criteria.',
  'Do not ask generic questions merely to make the brief look complete.',
  'Every question must explain why its answer matters to this particular request.',
  'Use impact to rate the consequence of a wrong assumption, uncertainty to rate how unknown the answer is, and dependency to rate how many downstream choices rely on it.',
  'For all three scores, 1 means low and 5 means high.',
  'Use free_text with no options when a meaningful answer cannot be represented by a small set of choices.',
  'For choice questions, provide at least two distinct options and state concrete trade-offs for each option.',
  'Recommend an option only when the provided context supports a reasoned recommendation; otherwise omit recommendedOptionIndex.',
  'Do not invent preferences or constraints. Ask when a decision is genuinely unresolved.',
  'Return no more than the allowed question batch. Return an empty questions array when no consequential gaps remain.',
  'Return one JSON object matching the supplied JSON Schema. Do not include Markdown or additional properties.',
].join(' ');

export interface AnalyzeGapsOptions {
  provider: ModelProvider;
  project: ProjectBrief;
  model: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Identifies missing information from a deliberately scoped project snapshot.
 * It never mutates or persists the project.
 */
export async function analyzeGaps(options: AnalyzeGapsOptions): Promise<GapAnalysisResult> {
  const context = buildGapAnalysisContext(options.project);
  const request: ModelRequest<GapAnalysisContext> = {
    operation: GAP_ANALYSIS_OPERATION,
    operationVersion: GAP_ANALYSIS_OPERATION_VERSION,
    model: options.model,
    systemPrompt: `${GAP_ANALYSIS_SYSTEM_PROMPT}\n\nJSON schema:\n${JSON.stringify(GAP_ANALYSIS_JSON_SCHEMA)}`,
    outputSchema: GAP_ANALYSIS_JSON_SCHEMA,
    input: context,
    timeoutMs: options.timeoutMs ?? GAP_ANALYSIS_TIMEOUT_MS,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  const result = await options.provider.generate<GapAnalysisContext, unknown>(request);

  if (result.finishReason === 'length') {
    throw new ModelProviderError(
      'invalid_response',
      'The gap-analysis response was truncated. Try a shorter brief or a different model.',
      { providerId: result.providerId },
    );
  }

  const parsed = GapAnalysisSchema.safeParse(result.output);

  if (!parsed.success) {
    throw new ModelProviderError(
      'invalid_response',
      'The model response did not match the gap-analysis schema. Your project has not been changed.',
      { providerId: result.providerId, cause: parsed.error },
    );
  }

  const knownRequirementIds = new Set(options.project.requirements.map((requirement) => requirement.id));

  for (const question of parsed.data.questions) {
    for (const requirementId of question.relatedRequirementIds) {
      if (!knownRequirementIds.has(requirementId)) {
        throw new ModelProviderError(
          'invalid_response',
          'The gap analysis referenced a requirement that does not exist in this project. Your project has not been changed.',
          { providerId: result.providerId },
        );
      }
    }
  }

  const knownPrompts = options.project.questions.map((question) => question.prompt);
  const acceptedPrompts: string[] = [];
  const prioritized: Array<PrioritizedGapAnalysisQuestion & { sourceIndex: number }> = [];
  let duplicatesRemoved = 0;

  for (const [sourceIndex, question] of parsed.data.questions.entries()) {
    const duplicatesExisting = knownPrompts.some((prompt) =>
      areDuplicateQuestionPrompts(question.prompt, prompt),
    );
    const duplicatesBatch = acceptedPrompts.some((prompt) =>
      areDuplicateQuestionPrompts(question.prompt, prompt),
    );

    if (duplicatesExisting || duplicatesBatch) {
      duplicatesRemoved += 1;
      continue;
    }

    acceptedPrompts.push(question.prompt);
    prioritized.push({
      ...question,
      priorityScore: calculateQuestionPriorityScore(question.priority),
      sourceIndex,
    });
  }

  prioritized.sort(
    (left, right) =>
      right.priorityScore - left.priorityScore ||
      right.priority.impact - left.priority.impact ||
      right.priority.dependency - left.priority.dependency ||
      right.priority.uncertainty - left.priority.uncertainty ||
      left.sourceIndex - right.sourceIndex,
  );

  return {
    questions: prioritized.map(({ sourceIndex: _sourceIndex, ...question }) => question),
    duplicatesRemoved,
  };
}
