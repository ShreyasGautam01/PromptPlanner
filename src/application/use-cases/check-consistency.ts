import * as z from 'zod';
import {
  AssumptionStatusSchema,
  ConsistencyFindingCategorySchema,
  ConsistencyFindingSeveritySchema,
  DecisionStatusSchema,
  RequirementProvenanceSchema,
  RequirementStatusSchema,
  SectionStatusSchema,
  QuestionStatusSchema,
  type ConsistencyEntityReference,
  type ProjectBrief,
} from '../../domain/project/project.schema';
import { ModelProviderError, type ModelProvider, type ModelRequest } from '../ports/model-provider';

const requiredText = (maxLength: number) =>
  z
    .string()
    .min(1)
    .max(maxLength)
    .refine((value) => value.trim().length > 0);

const ConsistencyContextRequirementSchema = z
  .object({
    id: z.string().min(1).max(128),
    text: requiredText(20_000),
    provenance: RequirementProvenanceSchema,
    status: RequirementStatusSchema,
  })
  .strict();

const ConsistencyContextDecisionSchema = z
  .object({
    id: z.string().min(1).max(128),
    question: requiredText(2_000),
    context: requiredText(5_000),
    status: DecisionStatusSchema,
    options: z
      .array(
        z
          .object({
            label: requiredText(300),
            description: requiredText(3_000),
          })
          .strict(),
      )
      .max(12),
    selectedChoice: requiredText(2_000).optional(),
    rationale: requiredText(5_000).optional(),
  })
  .strict();

const ConsistencyContextSectionSchema = z
  .object({
    title: requiredText(160),
    content: z.string().max(50_000).optional(),
    status: SectionStatusSchema,
  })
  .strict();

const ConsistencyContextAssumptionSchema = z
  .object({
    statement: requiredText(5_000),
    status: AssumptionStatusSchema,
  })
  .strict();

const ConsistencyContextQuestionSchema = z
  .object({
    prompt: requiredText(2_000),
    status: QuestionStatusSchema,
    answerSummary: requiredText(12_000).optional(),
  })
  .strict();

const ConsistencyContextReviewSchema = z
  .object({
    fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
    title: requiredText(800),
    status: z.enum(['open', 'resolved', 'deferred']),
    reviewNote: requiredText(3_000).optional(),
  })
  .strict();

/** Scoped, read-only input sent to the model. Persistence metadata and references are omitted. */
export const ConsistencyCheckContextSchema = z
  .object({
    originalRequest: requiredText(100_000),
    summary: requiredText(5_000).optional(),
    workflowMode: z.enum(['quick_refinement', 'deep_planning']),
    taskCategory: z.enum([
      'general',
      'software',
      'research',
      'writing',
      'data_analysis',
      'debugging',
      'learning',
      'business',
    ]),
    sections: z.array(ConsistencyContextSectionSchema).max(100),
    requirements: z.array(ConsistencyContextRequirementSchema).max(500),
    decisions: z.array(ConsistencyContextDecisionSchema).max(300),
    assumptions: z.array(ConsistencyContextAssumptionSchema).max(300),
    questions: z.array(ConsistencyContextQuestionSchema).max(300),
    priorConsistencyReviews: z.array(ConsistencyContextReviewSchema).max(300),
  })
  .strict();

export type ConsistencyCheckContext = z.infer<typeof ConsistencyCheckContextSchema>;

const ConsistencyCandidateSchema = z
  .object({
    category: ConsistencyFindingCategorySchema,
    severity: ConsistencyFindingSeveritySchema,
    title: requiredText(800),
    explanation: requiredText(5_000),
    suggestedResolution: requiredText(3_000),
    entityRefs: z
      .array(
        z
          .object({
            kind: z.enum(['requirement', 'decision']),
            id: z.string().min(1).max(128),
          })
          .strict(),
      )
      .min(2)
      .max(6),
  })
  .strict()
  .superRefine((finding, context) => {
    const keys = finding.entityRefs.map((ref) => ref.kind + ':' + ref.id);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'A finding cannot link the same entity more than once.',
      });
    }

    const requirements = finding.entityRefs.filter((ref) => ref.kind === 'requirement').length;
    const decisions = finding.entityRefs.filter((ref) => ref.kind === 'decision').length;

    if (finding.category === 'requirement_conflict' && requirements < 2) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'Requirement conflicts must link at least two requirements.',
      });
    }
    if (finding.category === 'decision_conflict' && decisions < 2) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'Decision conflicts must link at least two decisions.',
      });
    }
    if (
      finding.category === 'requirement_decision_conflict' &&
      (requirements < 1 || decisions < 1)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'Cross-entity conflicts must link a requirement and a decision.',
      });
    }
  });

export const ConsistencyReportSchema = z
  .object({
    findings: z.array(ConsistencyCandidateSchema).max(20),
  })
  .strict();

export type ConsistencyFindingCandidate = z.infer<typeof ConsistencyCandidateSchema>;

export interface ConsistencyAnalysisFinding extends ConsistencyFindingCandidate {
  fingerprint: string;
}

export interface ConsistencyAnalysisResult {
  findings: ConsistencyAnalysisFinding[];
  duplicatesRemoved: number;
}

export const CONSISTENCY_CHECK_OPERATION = 'consistency-check';
export const CONSISTENCY_CHECK_OPERATION_VERSION = 1;
export const CONSISTENCY_CHECK_TIMEOUT_MS = 180_000;
export const MAX_CONSISTENCY_FINDINGS = 20;

export function buildConsistencyCheckContext(project: ProjectBrief): ConsistencyCheckContext {
  return ConsistencyCheckContextSchema.parse({
    originalRequest: project.originalRequest,
    ...(project.summary ? { summary: project.summary } : {}),
    workflowMode: project.workflowMode,
    taskCategory: project.taskCategory,
    sections: project.sections
      .filter((section) => section.status !== 'not_applicable')
      .map((section) => ({
        title: section.title,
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
      const selectedOption = decision.options.find(
        (option) => option.id === decision.selectedOptionId,
      );
      return {
        id: decision.id,
        question: decision.question,
        context: decision.context,
        status: decision.status,
        options: decision.options.map((option) => ({
          label: option.label,
          description: option.description,
        })),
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
    questions: project.questions.map((question) => {
      const selectedLabels = (question.response?.selectedOptionIds ?? [])
        .map((id) => question.options.find((option) => option.id === id)?.label)
        .filter((label): label is string => Boolean(label));
      const answerSummary = [
        question.response?.text,
        ...(selectedLabels.length > 0 ? ['Selected: ' + selectedLabels.join('; ')] : []),
      ]
        .filter(Boolean)
        .join('\n');
      return {
        prompt: question.prompt,
        status: question.status,
        ...(answerSummary ? { answerSummary } : {}),
      };
    }),
    priorConsistencyReviews: project.consistencyFindings.map((finding) => ({
      fingerprint: finding.fingerprint,
      title: finding.title,
      status: finding.status,
      ...(finding.reviewNote ? { reviewNote: finding.reviewNote } : {}),
    })),
  });
}

export const CONSISTENCY_CHECK_JSON_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      maxItems: MAX_CONSISTENCY_FINDINGS,
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['requirement_conflict', 'decision_conflict', 'requirement_decision_conflict'],
          },
          severity: { type: 'string', enum: ['low', 'medium', 'high'] },
          title: { type: 'string', minLength: 1, maxLength: 800 },
          explanation: { type: 'string', minLength: 1, maxLength: 5_000 },
          suggestedResolution: { type: 'string', minLength: 1, maxLength: 3_000 },
          entityRefs: {
            type: 'array',
            minItems: 2,
            maxItems: 6,
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['requirement', 'decision'] },
                id: { type: 'string', minLength: 1, maxLength: 128 },
              },
              required: ['kind', 'id'],
              additionalProperties: false,
            },
          },
        },
        required: [
          'category',
          'severity',
          'title',
          'explanation',
          'suggestedResolution',
          'entityRefs',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
} as const satisfies Readonly<Record<string, unknown>>;

const CONSISTENCY_SYSTEM_PROMPT = [
  'You are a careful requirements consistency analyst.',
  'Find only explicit contradictions between active requirements and decisions, including contradictions between two requirements, two decisions, or a requirement and a decision.',
  'Only accepted requirements and decided decisions are authoritative commitments eligible to be linked in a contradiction. Do not report proposed, deferred, pending, rejected, or skipped items as one side of a contradiction.',
  'Do not treat a missing detail, a reasonable difference in scope, a dependency, or an unanswered question as a contradiction.',
  'Do not infer a conflict from absent information. Every finding must quote or accurately paraphrase the incompatible claims and explain why they cannot both hold.',
  'Do not report rejected requirements as active constraints. Ignore contradictions involving rejected or unresolved entities.',
  'Link each finding to at least two exact existing entity IDs. Requirement conflicts require two requirements; decision conflicts require two decisions; cross-conflicts require at least one of each.',
  'Do not invent entity IDs, rewrite requirements, change decision selections, or claim a conflict is resolved.',
  'Use severity low, medium, or high according to the practical impact of leaving the contradiction unresolved.',
  "Suggest a possible next step, but do not choose the user's resolution. Preserve both sides as they are.",
  'Prior resolved or deferred findings are shown for context. Do not repeat the same finding unless the current entity content still contains a materially different contradiction.',
  'Return an empty findings array when no explicit contradictions are present.',
  'Return one JSON object matching the supplied JSON Schema. Do not include Markdown or extra properties.',
].join(' ');

function referenceSnapshot(project: ProjectBrief, reference: ConsistencyEntityReference): unknown {
  if (reference.kind === 'requirement') {
    const requirement = project.requirements.find((item) => item.id === reference.id);
    return requirement
      ? {
          kind: 'requirement',
          id: requirement.id,
          text: requirement.text,
          status: requirement.status,
          provenance: requirement.provenance,
        }
      : null;
  }

  const decision = project.decisions.find((item) => item.id === reference.id);
  if (!decision) return null;
  const selectedOption = decision.options.find((option) => option.id === decision.selectedOptionId);
  return {
    kind: 'decision',
    id: decision.id,
    question: decision.question,
    context: decision.context,
    status: decision.status,
    options: decision.options.map((option) => ({
      label: option.label,
      description: option.description,
    })),
    selectedChoice: selectedOption?.label ?? decision.customSelection ?? null,
    rationale: decision.rationale ?? null,
  };
}

/** Stable two-lane FNV-style hash used only for report de-duplication, never security. */
export function createConsistencyFingerprint(
  project: ProjectBrief,
  category: ConsistencyFindingCandidate['category'],
  entityRefs: ConsistencyEntityReference[],
): string {
  const orderedRefs = [...entityRefs].sort((left, right) =>
    (left.kind + ':' + left.id).localeCompare(right.kind + ':' + right.id),
  );
  const canonical = JSON.stringify({
    category,
    entities: orderedRefs.map((reference) => referenceSnapshot(project, reference)),
  });
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;

  for (let index = 0; index < canonical.length; index += 1) {
    const code = canonical.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }

  return (first >>> 0).toString(16).padStart(8, '0') + (second >>> 0).toString(16).padStart(8, '0');
}

export interface CheckConsistencyOptions {
  provider: ModelProvider;
  project: ProjectBrief;
  model: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Runs a read-only consistency analysis. It never edits or persists ProjectBrief. */
export async function checkConsistency(
  options: CheckConsistencyOptions,
): Promise<ConsistencyAnalysisResult> {
  const input = buildConsistencyCheckContext(options.project);
  const request: ModelRequest<ConsistencyCheckContext> = {
    operation: CONSISTENCY_CHECK_OPERATION,
    operationVersion: CONSISTENCY_CHECK_OPERATION_VERSION,
    model: options.model,
    systemPrompt:
      CONSISTENCY_SYSTEM_PROMPT +
      '\\n\\nJSON schema:\\n' +
      JSON.stringify(CONSISTENCY_CHECK_JSON_SCHEMA),
    outputSchema: CONSISTENCY_CHECK_JSON_SCHEMA,
    input,
    timeoutMs: options.timeoutMs ?? CONSISTENCY_CHECK_TIMEOUT_MS,
    ...(options.signal ? { signal: options.signal } : {}),
  };
  const result = await options.provider.generate<ConsistencyCheckContext, unknown>(request);

  if (result.finishReason === 'length') {
    throw new ModelProviderError(
      'invalid_response',
      'The consistency-check response was truncated. Try a shorter brief or a different model.',
      { providerId: result.providerId },
    );
  }

  const parsed = ConsistencyReportSchema.safeParse(result.output);
  if (!parsed.success) {
    throw new ModelProviderError(
      'invalid_response',
      'The model response did not match the consistency-report schema. Your project has not been changed.',
      { providerId: result.providerId, cause: parsed.error },
    );
  }

  const knownRequirements = new Map(options.project.requirements.map((item) => [item.id, item]));
  const knownDecisions = new Map(options.project.decisions.map((item) => [item.id, item]));
  const knownFingerprints = new Set(
    options.project.consistencyFindings.map((finding) => finding.fingerprint),
  );
  const accepted: ConsistencyAnalysisFinding[] = [];
  let duplicatesRemoved = 0;

  for (const finding of parsed.data.findings) {
    for (const reference of finding.entityRefs) {
      const requirement =
        reference.kind === 'requirement' ? knownRequirements.get(reference.id) : undefined;
      const decision = reference.kind === 'decision' ? knownDecisions.get(reference.id) : undefined;
      if (!requirement && !decision) {
        throw new ModelProviderError(
          'invalid_response',
          'The consistency report referenced a requirement or decision that does not exist in this project. Your project has not been changed.',
          { providerId: result.providerId },
        );
      }
      if (
        (requirement && requirement.status !== 'accepted') ||
        (decision && decision.status !== 'decided')
      ) {
        throw new ModelProviderError(
          'invalid_response',
          'Consistency findings must link only to accepted requirements or decided decisions. Your project has not been changed.',
          { providerId: result.providerId },
        );
      }
    }

    const fingerprint = createConsistencyFingerprint(
      options.project,
      finding.category,
      finding.entityRefs,
    );
    if (knownFingerprints.has(fingerprint)) {
      duplicatesRemoved += 1;
      continue;
    }

    knownFingerprints.add(fingerprint);
    accepted.push({ ...finding, fingerprint });
  }

  const severityOrder = { high: 3, medium: 2, low: 1 } as const;
  accepted.sort(
    (left, right) =>
      severityOrder[right.severity] - severityOrder[left.severity] ||
      left.title.localeCompare(right.title),
  );

  return { findings: accepted, duplicatesRemoved };
}
