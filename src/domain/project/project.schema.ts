import * as z from 'zod';

/**
 * Increment only when the persisted ProjectBrief shape changes.
 * Add a deterministic migration for each version step before incrementing.
 */
export const PROJECT_SCHEMA_VERSION = 4 as const;

export const MAX_PROJECT_REQUEST_LENGTH = 100_000;

const IdSchema = z.string().min(1).max(128);
const nonBlankText = (maxLength = 20_000) =>
  z
    .string()
    .max(maxLength)
    .refine((value) => value.trim().length > 0, 'Text must not be blank.');
const IsoDateTimeSchema = z.iso.datetime();

export const WorkflowModeSchema = z.enum(['quick_refinement', 'deep_planning']);

export const TaskCategorySchema = z.enum([
  'general',
  'software',
  'research',
  'writing',
  'data_analysis',
  'debugging',
  'learning',
  'business',
]);

export const RequirementProvenanceSchema = z.enum(['user', 'ai_proposed', 'derived_from_decision']);

export const RequirementStatusSchema = z.enum(['proposed', 'accepted', 'rejected', 'deferred']);

export const SectionStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'complete',
  'not_applicable',
  'deferred',
]);

export const AgentExportTargetSchema = z.enum(['none', 'repository_instructions', 'agent_skill']);

export const SectionSchema = z
  .object({
    id: IdSchema,
    key: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    title: nonBlankText(160),
    description: nonBlankText(2_000).optional(),
    content: z.string().max(50_000).optional(),
    /** Explicitly controls whether this section can become an agent-facing export. */
    agentExportTarget: AgentExportTargetSchema.default('none'),
    status: SectionStatusSchema,
    order: z.number().int().min(0).max(10_000),
  })
  .strict();

export const QuestionStatusSchema = z.enum(['open', 'answered', 'skipped', 'deferred']);

export const QuestionResponseTypeSchema = z.enum([
  'single_choice',
  'multiple_choice',
  'free_text',
  'confirmation',
]);

export const DecisionStatusSchema = z.enum(['pending', 'decided', 'deferred']);

export const AssumptionStatusSchema = z.enum(['unconfirmed', 'accepted', 'rejected', 'deferred']);

export const AssumptionProvenanceSchema = RequirementProvenanceSchema;

export const ExportFormatSchema = z.enum([
  'prompt_markdown',
  'project_package',
  'project_backup_json',
  'agents_md',
  'agent_skill',
]);

export const RequirementSchema = z
  .object({
    id: IdSchema,
    text: nonBlankText(),
    /**
     * Original wording is retained when the proposed/approved text is edited.
     * It is intentionally not normalized or trimmed.
     */
    originalText: z.string().max(20_000).optional(),
    provenance: RequirementProvenanceSchema,
    status: RequirementStatusSchema,
    sectionId: IdSchema.optional(),
    questionId: IdSchema.optional(),
    decisionId: IdSchema.optional(),
    referenceIds: z.array(IdSchema).max(100),
    rationale: nonBlankText(5_000).optional(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict()
  .superRefine((requirement, context) => {
    if (requirement.provenance === 'derived_from_decision' && !requirement.decisionId) {
      context.addIssue({
        code: 'custom',
        path: ['decisionId'],
        message: 'A requirement derived from a decision must reference that decision.',
      });
    }

    if (Date.parse(requirement.updatedAt) < Date.parse(requirement.createdAt)) {
      context.addIssue({
        code: 'custom',
        path: ['updatedAt'],
        message: 'updatedAt cannot be earlier than createdAt.',
      });
    }
  });

export const QuestionOptionSchema = z
  .object({
    id: IdSchema,
    label: nonBlankText(300),
    description: nonBlankText(2_000).optional(),
    tradeoffs: z.array(nonBlankText(1_000)).max(10),
  })
  .strict();

export const QuestionPrioritySchema = z
  .object({
    impact: z.number().int().min(1).max(5),
    uncertainty: z.number().int().min(1).max(5),
    dependency: z.number().int().min(1).max(5),
  })
  .strict();

export const QuestionResponseSchema = z
  .object({
    selectedOptionIds: z.array(IdSchema).max(12).optional(),
    text: nonBlankText(10_000).optional(),
    answeredAt: IsoDateTimeSchema,
  })
  .strict()
  .refine(
    (response) => (response.selectedOptionIds?.length ?? 0) > 0 || Boolean(response.text?.trim()),
    'A response must include a selected option or non-blank text.',
  );

export const ClarificationQuestionSchema = z
  .object({
    id: IdSchema,
    prompt: nonBlankText(2_000),
    whyItMatters: nonBlankText(5_000),
    responseType: QuestionResponseTypeSchema,
    status: QuestionStatusSchema,
    priority: QuestionPrioritySchema,
    options: z.array(QuestionOptionSchema).max(12),
    recommendedOptionId: IdSchema.optional(),
    response: QuestionResponseSchema.optional(),
    relatedRequirementIds: z.array(IdSchema).max(100),
    createdAt: IsoDateTimeSchema,
  })
  .strict()
  .superRefine((question, context) => {
    const optionIds = question.options.map((option) => option.id);
    const uniqueOptionIds = new Set(optionIds);

    if (uniqueOptionIds.size !== optionIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Option IDs must be unique within a question.',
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

    if (question.recommendedOptionId && !uniqueOptionIds.has(question.recommendedOptionId)) {
      context.addIssue({
        code: 'custom',
        path: ['recommendedOptionId'],
        message: 'The recommended option must belong to this question.',
      });
    }

    if (question.status === 'answered' && !question.response) {
      context.addIssue({
        code: 'custom',
        path: ['response'],
        message: 'An answered question must contain a response.',
      });
    }

    if (question.status !== 'answered' && question.response) {
      context.addIssue({
        code: 'custom',
        path: ['response'],
        message: 'Only an answered question may contain a final response.',
      });
    }

    if (question.response) {
      const selectedIds = question.response.selectedOptionIds ?? [];

      if (new Set(selectedIds).size !== selectedIds.length) {
        context.addIssue({
          code: 'custom',
          path: ['response', 'selectedOptionIds'],
          message: 'A response cannot select the same option more than once.',
        });
      }

      for (const [index, selectedId] of selectedIds.entries()) {
        if (!uniqueOptionIds.has(selectedId)) {
          context.addIssue({
            code: 'custom',
            path: ['response', 'selectedOptionIds', index],
            message: 'Every selected option must belong to this question.',
          });
        }
      }

      if (
        (question.responseType === 'single_choice' || question.responseType === 'confirmation') &&
        selectedIds.length > 1
      ) {
        context.addIssue({
          code: 'custom',
          path: ['response', 'selectedOptionIds'],
          message: 'This question accepts only one selected option.',
        });
      }

      if (question.responseType === 'free_text' && !question.response.text?.trim()) {
        context.addIssue({
          code: 'custom',
          path: ['response', 'text'],
          message: 'A free-text question requires a text response.',
        });
      }

      if (
        question.responseType !== 'free_text' &&
        selectedIds.length === 0 &&
        !question.response.text?.trim()
      ) {
        context.addIssue({
          code: 'custom',
          path: ['response'],
          message: 'Select an option or provide a custom response.',
        });
      }
    }
  });

export const DecisionOptionSchema = z
  .object({
    id: IdSchema,
    label: nonBlankText(300),
    description: nonBlankText(3_000),
    advantages: z.array(nonBlankText(1_000)).max(20),
    disadvantages: z.array(nonBlankText(1_000)).max(20),
    costImplications: nonBlankText(2_000).optional(),
    complexity: z.enum(['low', 'medium', 'high']).optional(),
  })
  .strict();

export const DecisionSchema = z
  .object({
    id: IdSchema,
    question: nonBlankText(2_000),
    context: nonBlankText(5_000),
    status: DecisionStatusSchema,
    options: z.array(DecisionOptionSchema).min(2).max(12),
    recommendedOptionId: IdSchema.optional(),
    selectedOptionId: IdSchema.optional(),
    customSelection: nonBlankText(2_000).optional(),
    rationale: nonBlankText(5_000).optional(),
    decidedAt: IsoDateTimeSchema.optional(),
    relatedRequirementIds: z.array(IdSchema).max(100),
  })
  .strict()
  .superRefine((decision, context) => {
    const optionIds = decision.options.map((option) => option.id);
    const uniqueOptionIds = new Set(optionIds);

    if (uniqueOptionIds.size !== optionIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Option IDs must be unique within a decision.',
      });
    }

    if (decision.recommendedOptionId && !uniqueOptionIds.has(decision.recommendedOptionId)) {
      context.addIssue({
        code: 'custom',
        path: ['recommendedOptionId'],
        message: 'The recommended option must belong to this decision.',
      });
    }

    if (decision.selectedOptionId && !uniqueOptionIds.has(decision.selectedOptionId)) {
      context.addIssue({
        code: 'custom',
        path: ['selectedOptionId'],
        message: 'The selected option must belong to this decision.',
      });
    }

    if (decision.selectedOptionId && decision.customSelection) {
      context.addIssue({
        code: 'custom',
        path: ['customSelection'],
        message: 'Use either a listed option or a custom selection, not both.',
      });
    }

    if (decision.status === 'decided') {
      if (!decision.selectedOptionId && !decision.customSelection) {
        context.addIssue({
          code: 'custom',
          path: ['selectedOptionId'],
          message: 'A decided decision must record a listed or custom selection.',
        });
      }

      if (!decision.decidedAt) {
        context.addIssue({
          code: 'custom',
          path: ['decidedAt'],
          message: 'A decided decision must record when it was decided.',
        });
      }
    }

    if (
      decision.status !== 'decided' &&
      (decision.selectedOptionId || decision.customSelection || decision.decidedAt)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'A selection and decidedAt are valid only after the decision is decided.',
      });
    }
  });

export const ConsistencyEntityReferenceSchema = z
  .object({
    kind: z.enum(['requirement', 'decision']),
    id: IdSchema,
  })
  .strict();

export const ConsistencyFindingCategorySchema = z.enum([
  'requirement_conflict',
  'decision_conflict',
  'requirement_decision_conflict',
]);
export const ConsistencyFindingSeveritySchema = z.enum(['low', 'medium', 'high']);
export const ConsistencyFindingStatusSchema = z.enum(['open', 'resolved', 'deferred']);

export const ConsistencyFindingSchema = z
  .object({
    id: IdSchema,
    /** Stable non-cryptographic key derived from the conflicting entity snapshots. */
    fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
    category: ConsistencyFindingCategorySchema,
    severity: ConsistencyFindingSeveritySchema,
    title: nonBlankText(800),
    explanation: nonBlankText(5_000),
    suggestedResolution: nonBlankText(3_000),
    entityRefs: z.array(ConsistencyEntityReferenceSchema).min(2).max(6),
    status: ConsistencyFindingStatusSchema,
    reviewNote: nonBlankText(3_000).optional(),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .strict()
  .superRefine((finding, context) => {
    const refKeys = finding.entityRefs.map((ref) => ref.kind + ':' + ref.id);

    if (new Set(refKeys).size !== refKeys.length) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'A consistency finding cannot link the same entity more than once.',
      });
    }

    const requirementCount = finding.entityRefs.filter((ref) => ref.kind === 'requirement').length;
    const decisionCount = finding.entityRefs.filter((ref) => ref.kind === 'decision').length;

    if (finding.category === 'requirement_conflict' && requirementCount < 2) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'A requirement conflict must link at least two requirements.',
      });
    }

    if (finding.category === 'decision_conflict' && decisionCount < 2) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'A decision conflict must link at least two decisions.',
      });
    }

    if (
      finding.category === 'requirement_decision_conflict' &&
      (requirementCount < 1 || decisionCount < 1)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['entityRefs'],
        message: 'A requirement-decision conflict must link at least one of each entity type.',
      });
    }

    if (finding.status === 'resolved' && !finding.reviewNote) {
      context.addIssue({
        code: 'custom',
        path: ['reviewNote'],
        message: 'A resolved finding must include the user’s resolution note.',
      });
    }

    if (finding.status === 'open' && finding.reviewNote) {
      context.addIssue({
        code: 'custom',
        path: ['reviewNote'],
        message: 'An open finding cannot contain a resolution or deferral note.',
      });
    }

    if (Date.parse(finding.updatedAt) < Date.parse(finding.createdAt)) {
      context.addIssue({
        code: 'custom',
        path: ['updatedAt'],
        message: 'updatedAt cannot be earlier than createdAt.',
      });
    }
  });

export const AssumptionSchema = z
  .object({
    id: IdSchema,
    statement: nonBlankText(5_000),
    rationale: nonBlankText(5_000).optional(),
    provenance: AssumptionProvenanceSchema,
    status: AssumptionStatusSchema,
    relatedRequirementIds: z.array(IdSchema).max(100),
    createdAt: IsoDateTimeSchema,
  })
  .strict();

const ReferenceBaseSchema = z.object({
  id: IdSchema,
  label: nonBlankText(300),
  description: nonBlankText(2_000).optional(),
});

const HttpUrlSchema = z.url().refine((value) => {
  const protocol = new URL(value).protocol;
  return protocol === 'http:' || protocol === 'https:';
}, 'Only HTTP and HTTPS references are supported.');

export const UrlReferenceSchema = ReferenceBaseSchema.extend({
  kind: z.literal('url'),
  url: HttpUrlSchema,
}).strict();

export const FileReferenceSchema = ReferenceBaseSchema.extend({
  kind: z.literal('file'),
  fileName: nonBlankText(255),
  mimeType: z.string().max(255).optional(),
  sizeBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
}).strict();

export const NoteReferenceSchema = ReferenceBaseSchema.extend({
  kind: z.literal('note'),
  note: nonBlankText(20_000),
}).strict();

export const ReferenceSchema = z.discriminatedUnion('kind', [
  UrlReferenceSchema,
  FileReferenceSchema,
  NoteReferenceSchema,
]);

export const ExportRecordSchema = z
  .object({
    id: IdSchema,
    format: ExportFormatSchema,
    generatedAt: IsoDateTimeSchema,
    projectRevision: z.number().int().positive(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
  })
  .strict();

export const ProjectBriefSchema = z
  .object({
    schemaVersion: z.literal(PROJECT_SCHEMA_VERSION),
    id: IdSchema,
    title: nonBlankText(160),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
    /** Set only while the project is archived; absence means active. */
    archivedAt: IsoDateTimeSchema.optional(),
    revision: z.number().int().positive(),
    workflowMode: WorkflowModeSchema,
    taskCategory: TaskCategorySchema,
    /**
     * Preserve this exactly as entered. Refinements belong in requirements,
     * not by mutating the original request.
     */
    originalRequest: z
      .string()
      .min(1)
      .max(MAX_PROJECT_REQUEST_LENGTH)
      .refine((value) => value.trim().length > 0, 'The original request cannot be blank.'),
    summary: nonBlankText(5_000).optional(),
    sections: z.array(SectionSchema).max(100),
    requirements: z.array(RequirementSchema).max(500),
    questions: z.array(ClarificationQuestionSchema).max(300),
    decisions: z.array(DecisionSchema).max(300),
    consistencyFindings: z.array(ConsistencyFindingSchema).max(300),
    assumptions: z.array(AssumptionSchema).max(300),
    references: z.array(ReferenceSchema).max(300),
    exportHistory: z.array(ExportRecordSchema).max(500),
  })
  .strict()
  .superRefine((project, context) => {
    if (Date.parse(project.updatedAt) < Date.parse(project.createdAt)) {
      context.addIssue({
        code: 'custom',
        path: ['updatedAt'],
        message: 'updatedAt cannot be earlier than createdAt.',
      });
    }

    if (project.archivedAt && Date.parse(project.archivedAt) < Date.parse(project.createdAt)) {
      context.addIssue({
        code: 'custom',
        path: ['archivedAt'],
        message: 'archivedAt cannot be earlier than createdAt.',
      });
    }

    const allEntities = [
      ...project.sections,
      ...project.requirements,
      ...project.questions,
      ...project.decisions,
      ...project.consistencyFindings,
      ...project.assumptions,
      ...project.references,
      ...project.exportHistory,
    ];
    const entityIds = new Set<string>();

    for (const entity of allEntities) {
      if (entityIds.has(entity.id)) {
        context.addIssue({
          code: 'custom',
          path: ['id'],
          message: `Entity ID "${entity.id}" is duplicated within the project.`,
        });
      }
      entityIds.add(entity.id);
    }

    const sectionIds = new Set(project.sections.map((section) => section.id));
    const questionIds = new Set(project.questions.map((question) => question.id));
    const decisionIds = new Set(project.decisions.map((decision) => decision.id));
    const requirementIds = new Set(project.requirements.map((requirement) => requirement.id));
    const referenceIds = new Set(project.references.map((reference) => reference.id));

    for (const [index, requirement] of project.requirements.entries()) {
      if (requirement.sectionId && !sectionIds.has(requirement.sectionId)) {
        context.addIssue({
          code: 'custom',
          path: ['requirements', index, 'sectionId'],
          message: 'The referenced section does not exist in this project.',
        });
      }

      if (requirement.questionId && !questionIds.has(requirement.questionId)) {
        context.addIssue({
          code: 'custom',
          path: ['requirements', index, 'questionId'],
          message: 'The referenced question does not exist in this project.',
        });
      }

      if (requirement.decisionId && !decisionIds.has(requirement.decisionId)) {
        context.addIssue({
          code: 'custom',
          path: ['requirements', index, 'decisionId'],
          message: 'The referenced decision does not exist in this project.',
        });
      }

      for (const [referenceIndex, referenceId] of requirement.referenceIds.entries()) {
        if (!referenceIds.has(referenceId)) {
          context.addIssue({
            code: 'custom',
            path: ['requirements', index, 'referenceIds', referenceIndex],
            message: 'The referenced source does not exist in this project.',
          });
        }
      }
    }

    for (const [index, question] of project.questions.entries()) {
      for (const [relatedIndex, requirementId] of question.relatedRequirementIds.entries()) {
        if (!requirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            path: ['questions', index, 'relatedRequirementIds', relatedIndex],
            message: 'The related requirement does not exist in this project.',
          });
        }
      }
    }

    for (const [index, decision] of project.decisions.entries()) {
      for (const [relatedIndex, requirementId] of decision.relatedRequirementIds.entries()) {
        if (!requirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            path: ['decisions', index, 'relatedRequirementIds', relatedIndex],
            message: 'The related requirement does not exist in this project.',
          });
        }
      }
    }

    for (const [index, finding] of project.consistencyFindings.entries()) {
      for (const [refIndex, reference] of finding.entityRefs.entries()) {
        const exists =
          reference.kind === 'requirement'
            ? requirementIds.has(reference.id)
            : decisionIds.has(reference.id);

        if (!exists) {
          context.addIssue({
            code: 'custom',
            path: ['consistencyFindings', index, 'entityRefs', refIndex, 'id'],
            message: 'The linked requirement or decision does not exist in this project.',
          });
        }
      }
    }

    for (const [index, assumption] of project.assumptions.entries()) {
      for (const [relatedIndex, requirementId] of assumption.relatedRequirementIds.entries()) {
        if (!requirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            path: ['assumptions', index, 'relatedRequirementIds', relatedIndex],
            message: 'The related requirement does not exist in this project.',
          });
        }
      }
    }

    for (const [index, exportRecord] of project.exportHistory.entries()) {
      if (exportRecord.projectRevision > project.revision) {
        context.addIssue({
          code: 'custom',
          path: ['exportHistory', index, 'projectRevision'],
          message: 'An export cannot come from a future project revision.',
        });
      }
    }
  });

export type WorkflowMode = z.infer<typeof WorkflowModeSchema>;
export type TaskCategory = z.infer<typeof TaskCategorySchema>;
export type RequirementProvenance = z.infer<typeof RequirementProvenanceSchema>;
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;
export type SectionStatus = z.infer<typeof SectionStatusSchema>;
export type AgentExportTarget = z.infer<typeof AgentExportTargetSchema>;
export type QuestionStatus = z.infer<typeof QuestionStatusSchema>;
export type QuestionResponseType = z.infer<typeof QuestionResponseTypeSchema>;
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;
export type AssumptionStatus = z.infer<typeof AssumptionStatusSchema>;
export type AssumptionProvenance = z.infer<typeof AssumptionProvenanceSchema>;
export type ExportFormat = z.infer<typeof ExportFormatSchema>;
export type ProjectSection = z.infer<typeof SectionSchema>;
export type ProjectRequirement = z.infer<typeof RequirementSchema>;
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;
export type QuestionResponse = z.infer<typeof QuestionResponseSchema>;
export type DecisionOption = z.infer<typeof DecisionOptionSchema>;
export type ProjectDecision = z.infer<typeof DecisionSchema>;
export type ConsistencyEntityReference = z.infer<typeof ConsistencyEntityReferenceSchema>;
export type ConsistencyFindingCategory = z.infer<typeof ConsistencyFindingCategorySchema>;
export type ConsistencyFindingSeverity = z.infer<typeof ConsistencyFindingSeveritySchema>;
export type ConsistencyFindingStatus = z.infer<typeof ConsistencyFindingStatusSchema>;
export type ConsistencyFinding = z.infer<typeof ConsistencyFindingSchema>;
export type ProjectAssumption = z.infer<typeof AssumptionSchema>;
export type ProjectReference = z.infer<typeof ReferenceSchema>;
export type ProjectExportRecord = z.infer<typeof ExportRecordSchema>;
export type ProjectBrief = z.infer<typeof ProjectBriefSchema>;

/**
 * Validates untrusted JSON and returns the normalized, strongly typed result.
 * Call this at import, persistence-load, and model-output boundaries.
 */
export function parseProjectBrief(input: unknown): ProjectBrief {
  return ProjectBriefSchema.parse(input);
}
