import * as z from 'zod';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { ModelProviderError, type ModelProvider, type ModelRequest } from '../ports/model-provider';

const requiredText = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .refine((value) => value.trim().length > 0, 'Text must not be blank.');

const OptionFactsSchema = z
  .object({
    label: requiredText(300),
    description: requiredText(3_000).optional(),
    advantages: z.array(requiredText(1_000)).max(20),
    disadvantages: z.array(requiredText(1_000)).max(20),
    tradeoffs: z.array(requiredText(1_000)).max(10),
    costImplications: requiredText(2_000).optional(),
    complexity: z.enum(['low', 'medium', 'high']).optional(),
  })
  .strict();

export const OptionExplanationContextSchema = z
  .object({
    question: requiredText(2_000),
    context: requiredText(5_000),
    option: OptionFactsSchema,
    alternatives: z.array(OptionFactsSchema).max(11),
    relatedAcceptedRequirements: z.array(requiredText(20_000)).max(30),
    decisionStatus: z.enum(['pending', 'decided', 'deferred']).optional(),
    currentSelection: requiredText(2_000).optional(),
    decisionRationale: requiredText(5_000).optional(),
  })
  .strict();

export type OptionExplanationContext = z.infer<typeof OptionExplanationContextSchema>;

export const OptionExplanationSchema = z
  .object({
    explanation: requiredText(4_000),
    bestFitWhen: z.array(requiredText(800)).max(6),
    tradeoffsAndRisks: z.array(requiredText(800)).max(8),
    unknownsToVerify: z.array(requiredText(800)).max(8),
    fitAssessment: z.enum(['strong_fit', 'conditional_fit', 'weak_fit', 'insufficient_context']),
    fitRationale: requiredText(2_000),
  })
  .strict();

export type OptionExplanation = z.infer<typeof OptionExplanationSchema>;

export const EXPLAIN_OPTION_OPERATION = 'explain-option';
export const EXPLAIN_OPTION_OPERATION_VERSION = 1;
export const EXPLAIN_OPTION_TIMEOUT_MS = 90_000;

function questionOptionFacts(option: ProjectBrief['questions'][number]['options'][number]) {
  return {
    label: option.label,
    ...(option.description ? { description: option.description } : {}),
    advantages: [],
    disadvantages: [],
    tradeoffs: option.tradeoffs,
  };
}

function decisionOptionFacts(option: ProjectBrief['decisions'][number]['options'][number]) {
  return {
    label: option.label,
    description: option.description,
    advantages: option.advantages,
    disadvantages: option.disadvantages,
    tradeoffs: [],
    ...(option.costImplications ? { costImplications: option.costImplications } : {}),
    ...(option.complexity ? { complexity: option.complexity } : {}),
  };
}

function linkedAcceptedRequirements(
  project: ProjectBrief,
  relatedRequirementIds: string[],
  relationField: 'questionId' | 'decisionId',
  relatedEntityId: string,
) {
  const ids = new Set(relatedRequirementIds);
  return project.requirements
    .filter(
      (requirement) =>
        requirement.status === 'accepted' &&
        (ids.has(requirement.id) || requirement[relationField] === relatedEntityId),
    )
    .map((requirement) => requirement.text);
}

/** Build a minimal context for explaining one clarification option; unrelated project data is excluded. */
export function buildClarificationOptionContext(
  project: ProjectBrief,
  question: ProjectBrief['questions'][number],
  option: ProjectBrief['questions'][number]['options'][number],
): OptionExplanationContext {
  return OptionExplanationContextSchema.parse({
    question: question.prompt,
    context: question.whyItMatters,
    option: questionOptionFacts(option),
    alternatives: question.options.filter((item) => item.id !== option.id).map(questionOptionFacts),
    relatedAcceptedRequirements: linkedAcceptedRequirements(
      project,
      question.relatedRequirementIds,
      'questionId',
      question.id,
    ),
  });
}

/** Build a minimal context for explaining one recorded decision option. */
export function buildDecisionOptionContext(
  project: ProjectBrief,
  decision: ProjectBrief['decisions'][number],
  option: ProjectBrief['decisions'][number]['options'][number],
): OptionExplanationContext {
  const selected = decision.options.find((item) => item.id === decision.selectedOptionId);
  const currentSelection = selected?.label ?? decision.customSelection;

  return OptionExplanationContextSchema.parse({
    question: decision.question,
    context: decision.context,
    option: decisionOptionFacts(option),
    alternatives: decision.options.filter((item) => item.id !== option.id).map(decisionOptionFacts),
    relatedAcceptedRequirements: linkedAcceptedRequirements(
      project,
      decision.relatedRequirementIds,
      'decisionId',
      decision.id,
    ),
    decisionStatus: decision.status,
    ...(currentSelection ? { currentSelection } : {}),
    ...(decision.rationale ? { decisionRationale: decision.rationale } : {}),
  });
}

const EXPLAIN_OPTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string', minLength: 1, maxLength: 4_000 },
    bestFitWhen: {
      type: 'array',
      maxItems: 6,
      items: { type: 'string', minLength: 1, maxLength: 800 },
    },
    tradeoffsAndRisks: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 800 },
    },
    unknownsToVerify: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 800 },
    },
    fitAssessment: {
      type: 'string',
      enum: ['strong_fit', 'conditional_fit', 'weak_fit', 'insufficient_context'],
    },
    fitRationale: { type: 'string', minLength: 1, maxLength: 2_000 },
  },
  required: [
    'explanation',
    'bestFitWhen',
    'tradeoffsAndRisks',
    'unknownsToVerify',
    'fitAssessment',
    'fitRationale',
  ],
  additionalProperties: false,
} as const satisfies Readonly<Record<string, unknown>>;

const EXPLAIN_OPTION_SYSTEM_PROMPT = [
  'You are a careful technical decision analyst. Explain only the selected option in the supplied context.',
  'Use the supplied question, context, option facts, alternatives, and directly linked accepted requirements. Do not assume any other project facts.',
  'Explain the option in accessible language without hiding technical accuracy. Define specialist terms briefly when they matter.',
  'Distinguish stated facts from assumptions. Do not invent prices, performance figures, security guarantees, compatibility, or implementation details.',
  'Explain the conditions in which this option fits, its concrete trade-offs and risks, and what must be verified before implementation.',
  'Assess fit only against the supplied context. Use insufficient_context when the evidence does not support a meaningful assessment.',
  'Do not claim this option is universally best, do not approve it, and do not change the project or imply that the user has selected it.',
  'A recommendation must be qualified and justified by the supplied requirements. Preserve meaningful uncertainty.',
  'Return one JSON object matching the supplied JSON Schema. Do not include Markdown or additional properties.',
].join(' ');

export interface ExplainOptionOptions {
  provider: ModelProvider;
  model: string;
  context: OptionExplanationContext;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Explain an option without mutating or persisting project state. */
export async function explainOption(options: ExplainOptionOptions): Promise<OptionExplanation> {
  const context = OptionExplanationContextSchema.parse(options.context);
  const request: ModelRequest<OptionExplanationContext> = {
    operation: EXPLAIN_OPTION_OPERATION,
    operationVersion: EXPLAIN_OPTION_OPERATION_VERSION,
    model: options.model,
    systemPrompt: `${EXPLAIN_OPTION_SYSTEM_PROMPT}\n\nJSON schema:\n${JSON.stringify(EXPLAIN_OPTION_JSON_SCHEMA)}`,
    outputSchema: EXPLAIN_OPTION_JSON_SCHEMA,
    input: context,
    timeoutMs: options.timeoutMs ?? EXPLAIN_OPTION_TIMEOUT_MS,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  const result = await options.provider.generate<OptionExplanationContext, unknown>(request);
  if (result.finishReason === 'length') {
    throw new ModelProviderError(
      'invalid_response',
      'The option explanation was truncated. Try a shorter context or a different model.',
      { providerId: result.providerId },
    );
  }

  const parsed = OptionExplanationSchema.safeParse(result.output);
  if (!parsed.success) {
    throw new ModelProviderError(
      'invalid_response',
      'The model response did not match the option-explanation schema. No project data was changed.',
      { providerId: result.providerId, cause: parsed.error },
    );
  }

  return parsed.data;
}
