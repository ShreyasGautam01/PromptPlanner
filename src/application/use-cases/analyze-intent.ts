import * as z from 'zod';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelRequest,
} from '../ports/model-provider';
import type { ProjectBrief } from '../../domain/project/project.schema';

const requiredText = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .refine((value) => value.trim().length > 0, 'Text must not be blank.');

const IntentAnalysisRequirementSchema = z
  .object({
    text: requiredText(2_000),
    rationale: requiredText(2_000).optional(),
  })
  .strict();

const IntentAnalysisAssumptionSchema = z
  .object({
    statement: requiredText(1_000),
    rationale: requiredText(2_000).optional(),
  })
  .strict();

/**
 * Version 1 describes a concise interpretation plus reviewable requirement
 * proposals and separately-labelled assumptions. It is not canonical project
 * state until the user chooses to save the proposals.
 */
export const IntentAnalysisSchema = z
  .object({
    summary: requiredText(3_000),
    objective: requiredText(3_000),
    targetUsers: z.array(requiredText(500)).max(8),
    desiredOutcomes: z.array(requiredText(1_000)).max(8),
    requirements: z.array(IntentAnalysisRequirementSchema).max(15),
    assumptions: z.array(IntentAnalysisAssumptionSchema).max(12),
  })
  .strict();

export type IntentAnalysis = z.infer<typeof IntentAnalysisSchema>;

/**
 * Provider-facing JSON Schema. Runtime Zod validation remains authoritative;
 * keeping this schema explicit avoids pretending that custom Zod refinements
 * can always be represented by JSON Schema.
 */
export const INTENT_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', minLength: 1, maxLength: 3_000 },
    objective: { type: 'string', minLength: 1, maxLength: 3_000 },
    targetUsers: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 500 },
    },
    desiredOutcomes: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 1_000 },
    },
    requirements: {
      type: 'array',
      maxItems: 15,
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', minLength: 1, maxLength: 2_000 },
          rationale: { type: 'string', minLength: 1, maxLength: 2_000 },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
    assumptions: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          statement: { type: 'string', minLength: 1, maxLength: 1_000 },
          rationale: { type: 'string', minLength: 1, maxLength: 2_000 },
        },
        required: ['statement'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'summary',
    'objective',
    'targetUsers',
    'desiredOutcomes',
    'requirements',
    'assumptions',
  ],
  additionalProperties: false,
} as const satisfies Readonly<Record<string, unknown>>;

export const INTENT_ANALYSIS_OPERATION = 'intent-analysis';
export const INTENT_ANALYSIS_OPERATION_VERSION = 1;
export const INTENT_ANALYSIS_TIMEOUT_MS = 180_000;

const INTENT_ANALYSIS_SYSTEM_PROMPT = [
  'You are a careful requirements analyst.',
  'Analyze only the user request and the supplied workflow/category metadata.',
  'Preserve the users intended outcome; do not expand scope with generic features.',
  'The summary and objective must accurately restate the request.',
  'List only requirements that are reasonably entailed by the request or clearly necessary to achieve its stated outcome.',
  'Do not invent user preferences, integrations, technologies, budgets, roles, or constraints.',
  'Put uncertain inferences in assumptions, not requirements.',
  'Keep each requirement specific and independently reviewable. Add a short rationale when useful.',
  'Target users and desired outcomes may be empty when the request does not establish them.',
  'Return one JSON object matching the supplied JSON schema. Do not include Markdown or additional properties.',
].join(' ');

export interface AnalyzeIntentOptions {
  provider: ModelProvider;
  project: Pick<ProjectBrief, 'originalRequest' | 'workflowMode' | 'taskCategory'>;
  model: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * Runs one versioned intent-analysis operation. It never mutates or persists
 * a project; callers must separately present and save the returned proposals.
 */
export async function analyzeIntent(options: AnalyzeIntentOptions): Promise<IntentAnalysis> {
  const request: ModelRequest<{
    originalRequest: string;
    workflowMode: ProjectBrief['workflowMode'];
    taskCategory: ProjectBrief['taskCategory'];
  }> = {
    operation: INTENT_ANALYSIS_OPERATION,
    operationVersion: INTENT_ANALYSIS_OPERATION_VERSION,
    model: options.model,
    systemPrompt: `${INTENT_ANALYSIS_SYSTEM_PROMPT}\n\nJSON schema:\n${JSON.stringify(INTENT_ANALYSIS_JSON_SCHEMA)}`,
    outputSchema: INTENT_ANALYSIS_JSON_SCHEMA,
    input: {
      originalRequest: options.project.originalRequest,
      workflowMode: options.project.workflowMode,
      taskCategory: options.project.taskCategory,
    },
    timeoutMs: options.timeoutMs ?? INTENT_ANALYSIS_TIMEOUT_MS,
    ...(options.signal ? { signal: options.signal } : {}),
  };

  const result = await options.provider.generate<typeof request.input, unknown>(request);

  if (result.finishReason === 'length') {
    throw new ModelProviderError(
      'invalid_response',
      'The model response was truncated. Try again with a different model or a shorter request.',
      { providerId: result.providerId },
    );
  }

  const parsed = IntentAnalysisSchema.safeParse(result.output);

  if (!parsed.success) {
    throw new ModelProviderError(
      'invalid_response',
      'The model response did not match the intent-analysis schema. Your project has not been changed.',
      { providerId: result.providerId, cause: parsed.error },
    );
  }

  return parsed.data;
}
