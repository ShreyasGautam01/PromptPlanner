import {
  parseProjectBrief,
  type ClarificationQuestion,
  type ProjectBrief,
  type ProjectRequirement,
  type QuestionResponse,
} from './project.schema';
import { areDuplicateQuestionPrompts, MAX_QUESTIONS_PER_GAP_ANALYSIS } from './project.policy';

export type CommandActor = 'user' | 'ai' | 'system';

export interface DomainCommandContext {
  /**
   * The caller must derive this value from the application boundary.
   * AI/provider code must always use actor: 'ai'.
   */
  actor: CommandActor;
  /** ISO 8601 timestamp supplied by the application clock. */
  now: string;
}

export interface CreateRequirementInput {
  id: string;
  text: string;
  sectionId?: string;
  questionId?: string;
  decisionId?: string;
  referenceIds?: string[];
  rationale?: string;
}

export interface AnswerQuestionInput {
  selectedOptionIds?: string[];
  text?: string;
}

export type DomainCommandErrorCode =
  | 'actor_not_allowed'
  | 'entity_not_found'
  | 'invalid_transition'
  | 'invalid_timestamp'
  | 'revision_overflow';

export class DomainCommandError extends Error {
  constructor(
    public readonly code: DomainCommandErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DomainCommandError';
  }
}

function requireActor(context: DomainCommandContext, expected: CommandActor): void {
  if (context.actor !== expected) {
    throw new DomainCommandError(
      'actor_not_allowed',
      `This command requires actor "${expected}", but received "${context.actor}".`,
    );
  }
}

function validateContext(project: ProjectBrief, context: DomainCommandContext): void {
  const now = Date.parse(context.now);

  if (!Number.isFinite(now)) {
    throw new DomainCommandError('invalid_timestamp', 'The command timestamp is invalid.');
  }

  if (now < Date.parse(project.updatedAt)) {
    throw new DomainCommandError(
      'invalid_timestamp',
      'A command cannot move updatedAt backwards in time.',
    );
  }

  if (!Number.isSafeInteger(project.revision + 1)) {
    throw new DomainCommandError(
      'revision_overflow',
      'The project revision cannot be incremented safely.',
    );
  }
}

function findRequirement(project: ProjectBrief, requirementId: string): ProjectRequirement {
  const requirement = project.requirements.find((item) => item.id === requirementId);

  if (!requirement) {
    throw new DomainCommandError(
      'entity_not_found',
      `Requirement "${requirementId}" was not found.`,
    );
  }

  return requirement;
}

function findQuestion(project: ProjectBrief, questionId: string): ClarificationQuestion {
  const question = project.questions.find((item) => item.id === questionId);

  if (!question) {
    throw new DomainCommandError('entity_not_found', `Question "${questionId}" was not found.`);
  }

  return question;
}

/**
 * Creates the next immutable project revision and validates the complete
 * result. No command mutates its input object or its nested arrays.
 */
function commitProjectChange(
  current: ProjectBrief,
  context: DomainCommandContext,
  patch: Partial<ProjectBrief>,
): ProjectBrief {
  validateContext(current, context);

  const next = parseProjectBrief({
    ...current,
    ...patch,
    // Keep this value sourced from the validated current project. There is
    // intentionally no command that can replace the original request.
    originalRequest: current.originalRequest,
    revision: current.revision + 1,
    updatedAt: context.now,
  });

  if (next.originalRequest !== current.originalRequest) {
    throw new Error('Invariant violated: originalRequest must remain unchanged.');
  }

  return next;
}

/**
 * AI-only creation path: generated content always enters the project as an
 * unaccepted proposal. The AI cannot select an accepted status.
 */
export function proposeRequirement(
  projectInput: ProjectBrief,
  input: CreateRequirementInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'ai');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  const requirement: ProjectRequirement = {
    id: input.id,
    text: input.text,
    provenance: 'ai_proposed',
    status: 'proposed',
    referenceIds: input.referenceIds ?? [],
    createdAt: context.now,
    updatedAt: context.now,
    ...(input.sectionId ? { sectionId: input.sectionId } : {}),
    ...(input.questionId ? { questionId: input.questionId } : {}),
    ...(input.decisionId ? { decisionId: input.decisionId } : {}),
    ...(input.rationale ? { rationale: input.rationale } : {}),
  };

  return commitProjectChange(project, context, {
    requirements: [...project.requirements, requirement],
  });
}

/**
 * User-stated requirements enter as accepted facts because the user supplied
 * them directly, rather than having a model infer them.
 */
export function addUserRequirement(
  projectInput: ProjectBrief,
  input: CreateRequirementInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  const requirement: ProjectRequirement = {
    id: input.id,
    text: input.text,
    provenance: 'user',
    status: 'accepted',
    referenceIds: input.referenceIds ?? [],
    createdAt: context.now,
    updatedAt: context.now,
    ...(input.sectionId ? { sectionId: input.sectionId } : {}),
    ...(input.questionId ? { questionId: input.questionId } : {}),
    ...(input.decisionId ? { decisionId: input.decisionId } : {}),
    ...(input.rationale ? { rationale: input.rationale } : {}),
  };

  return commitProjectChange(project, context, {
    requirements: [...project.requirements, requirement],
  });
}

function changeRequirementStatus(
  projectInput: ProjectBrief,
  requirementId: string,
  nextStatus: ProjectRequirement['status'],
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const requirement = findRequirement(project, requirementId);

  const allowedNextStatuses: Record<ProjectRequirement['status'], ProjectRequirement['status'][]> =
    {
      proposed: ['accepted', 'rejected', 'deferred'],
      accepted: ['rejected', 'deferred'],
      rejected: [],
      deferred: ['accepted', 'rejected'],
    };

  if (!allowedNextStatuses[requirement.status].includes(nextStatus)) {
    throw new DomainCommandError(
      'invalid_transition',
      `Cannot change requirement "${requirementId}" from "${requirement.status}" to "${nextStatus}".`,
    );
  }

  const updatedRequirement: ProjectRequirement = {
    ...requirement,
    status: nextStatus,
    updatedAt: context.now,
  };

  return commitProjectChange(project, context, {
    requirements: project.requirements.map((item) =>
      item.id === requirementId ? updatedRequirement : item,
    ),
  });
}

export function acceptRequirement(
  project: ProjectBrief,
  requirementId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeRequirementStatus(project, requirementId, 'accepted', context);
}

export function rejectRequirement(
  project: ProjectBrief,
  requirementId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeRequirementStatus(project, requirementId, 'rejected', context);
}

export function deferRequirement(
  project: ProjectBrief,
  requirementId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeRequirementStatus(project, requirementId, 'deferred', context);
}

/**
 * Text edits are user-only. The stable requirement ID is retained, and the
 * first pre-edit wording is captured once in originalText.
 */
export function editRequirementText(
  projectInput: ProjectBrief,
  requirementId: string,
  newText: string,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const requirement = findRequirement(project, requirementId);

  if (newText === requirement.text) {
    return project;
  }

  const updatedRequirement: ProjectRequirement = {
    ...requirement,
    text: newText,
    // Editing an already-approved AI proposal invalidates its prior approval.
    status:
      requirement.provenance === 'ai_proposed' && requirement.status === 'accepted'
        ? 'proposed'
        : requirement.status,
    originalText: requirement.originalText ?? requirement.text,
    updatedAt: context.now,
  };

  return commitProjectChange(project, context, {
    requirements: project.requirements.map((item) =>
      item.id === requirementId ? updatedRequirement : item,
    ),
  });
}

/**
 * A user response may answer an open or deferred question, or revise a
 * previous answer. Skipped questions must be explicitly reopened in a future
 * workflow before they can be answered again.
 */
export function answerQuestion(
  projectInput: ProjectBrief,
  questionId: string,
  input: AnswerQuestionInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const question = findQuestion(project, questionId);

  if (question.status === 'skipped') {
    throw new DomainCommandError(
      'invalid_transition',
      `Question "${questionId}" is skipped and cannot be answered without reopening it.`,
    );
  }

  const response: QuestionResponse = {
    ...(input.selectedOptionIds ? { selectedOptionIds: input.selectedOptionIds } : {}),
    ...(input.text !== undefined ? { text: input.text } : {}),
    answeredAt: context.now,
  };

  const updatedQuestion: ClarificationQuestion = {
    ...question,
    status: 'answered',
    response,
  };

  return commitProjectChange(project, context, {
    questions: project.questions.map((item) => (item.id === questionId ? updatedQuestion : item)),
  });
}

export function skipQuestion(
  projectInput: ProjectBrief,
  questionId: string,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const question = findQuestion(project, questionId);

  if (question.status !== 'open' && question.status !== 'deferred') {
    throw new DomainCommandError(
      'invalid_transition',
      `Cannot skip question "${questionId}" while its status is "${question.status}".`,
    );
  }

  const updatedQuestion: ClarificationQuestion = {
    ...question,
    status: 'skipped',
    response: undefined,
  };

  return commitProjectChange(project, context, {
    questions: project.questions.map((item) => (item.id === questionId ? updatedQuestion : item)),
  });
}

export function deferQuestion(
  projectInput: ProjectBrief,
  questionId: string,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const question = findQuestion(project, questionId);

  if (question.status !== 'open') {
    throw new DomainCommandError(
      'invalid_transition',
      `Cannot defer question "${questionId}" while its status is "${question.status}".`,
    );
  }

  const updatedQuestion: ClarificationQuestion = {
    ...question,
    status: 'deferred',
    response: undefined,
  };

  return commitProjectChange(project, context, {
    questions: project.questions.map((item) => (item.id === questionId ? updatedQuestion : item)),
  });
}

export interface AddProjectSectionInput {
  id: string;
  key: string;
  title: string;
  description?: string;
}

export interface UpdateProjectSectionInput {
  title: string;
  content: string;
  status: ProjectBrief['sections'][number]['status'];
  description?: string;
  agentExportTarget?: ProjectBrief['sections'][number]['agentExportTarget'];
}

export interface AddUserAssumptionInput {
  id: string;
  statement: string;
  rationale?: string;
}

function findSection(project: ProjectBrief, sectionId: string) {
  const section = project.sections.find((item) => item.id === sectionId);

  if (!section) {
    throw new DomainCommandError('entity_not_found', `Section "${sectionId}" was not found.`);
  }

  return section;
}

function findAssumption(project: ProjectBrief, assumptionId: string) {
  const assumption = project.assumptions.find((item) => item.id === assumptionId);

  if (!assumption) {
    throw new DomainCommandError('entity_not_found', `Assumption "${assumptionId}" was not found.`);
  }

  return assumption;
}

/** Adds a user-defined brief section with a stable ID and append-only order. */
export function addProjectSection(
  projectInput: ProjectBrief,
  input: AddProjectSectionInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  if (project.sections.some((section) => section.key === input.key)) {
    throw new DomainCommandError(
      'invalid_transition',
      `A section with key "${input.key}" already exists.`,
    );
  }

  const section: ProjectBrief['sections'][number] = {
    id: input.id,
    key: input.key,
    title: input.title,
    status: 'not_started',
    agentExportTarget: 'none',
    order: project.sections.reduce((maximum, item) => Math.max(maximum, item.order), -1) + 1,
    content: '',
    ...(input.description ? { description: input.description } : {}),
  };

  return commitProjectChange(project, context, {
    sections: [...project.sections, section],
  });
}

/** Updates a section's editable title, body, and progress state. */
export function updateProjectSection(
  projectInput: ProjectBrief,
  sectionId: string,
  input: UpdateProjectSectionInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const section = findSection(project, sectionId);

  const nextDescription =
    input.description === undefined
      ? section.description
      : input.description.trim()
        ? input.description
        : undefined;
  const nextAgentExportTarget = input.agentExportTarget ?? section.agentExportTarget;

  if (
    section.title === input.title &&
    (section.content ?? '') === input.content &&
    section.status === input.status &&
    section.description === nextDescription &&
    section.agentExportTarget === nextAgentExportTarget
  ) {
    return project;
  }

  const updatedSection = {
    ...section,
    title: input.title,
    content: input.content,
    status: input.status,
    description: nextDescription,
    agentExportTarget: nextAgentExportTarget,
  };

  return commitProjectChange(project, context, {
    sections: project.sections.map((item) => (item.id === sectionId ? updatedSection : item)),
  });
}

/**
 * A user can record an uncertain premise without claiming it is already true.
 * It starts unconfirmed and remains separate from accepted requirements.
 */
export function addUserAssumption(
  projectInput: ProjectBrief,
  input: AddUserAssumptionInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  const assumption: ProjectBrief['assumptions'][number] = {
    id: input.id,
    statement: input.statement,
    provenance: 'user',
    status: 'unconfirmed',
    relatedRequirementIds: [],
    createdAt: context.now,
    ...(input.rationale ? { rationale: input.rationale } : {}),
  };

  return commitProjectChange(project, context, {
    assumptions: [...project.assumptions, assumption],
  });
}

function changeAssumptionStatus(
  projectInput: ProjectBrief,
  assumptionId: string,
  nextStatus: ProjectBrief['assumptions'][number]['status'],
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const assumption = findAssumption(project, assumptionId);

  const allowedNextStatuses: Record<
    ProjectBrief['assumptions'][number]['status'],
    ProjectBrief['assumptions'][number]['status'][]
  > = {
    unconfirmed: ['accepted', 'rejected', 'deferred'],
    accepted: ['rejected', 'deferred'],
    rejected: [],
    deferred: ['accepted', 'rejected'],
  };

  if (!allowedNextStatuses[assumption.status].includes(nextStatus)) {
    throw new DomainCommandError(
      'invalid_transition',
      `Cannot change assumption "${assumptionId}" from "${assumption.status}" to "${nextStatus}".`,
    );
  }

  return commitProjectChange(project, context, {
    assumptions: project.assumptions.map((item) =>
      item.id === assumptionId ? { ...item, status: nextStatus } : item,
    ),
  });
}

export function acceptAssumption(
  project: ProjectBrief,
  assumptionId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeAssumptionStatus(project, assumptionId, 'accepted', context);
}

export function rejectAssumption(
  project: ProjectBrief,
  assumptionId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeAssumptionStatus(project, assumptionId, 'rejected', context);
}

export function deferAssumption(
  project: ProjectBrief,
  assumptionId: string,
  context: DomainCommandContext,
): ProjectBrief {
  return changeAssumptionStatus(project, assumptionId, 'deferred', context);
}

export interface AddAiAnalysisProposalsInput {
  requirements: Array<{
    id: string;
    text: string;
    rationale?: string;
  }>;
  assumptions: Array<{
    id: string;
    statement: string;
    rationale?: string;
  }>;
}

/**
 * Saves one validated intent-analysis batch as unresolved AI-originated items.
 * A single project revision is created, and no item is accepted implicitly.
 */
export function addAiAnalysisProposals(
  projectInput: ProjectBrief,
  input: AddAiAnalysisProposalsInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'ai');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  if (input.requirements.length === 0 && input.assumptions.length === 0) {
    throw new DomainCommandError(
      'invalid_transition',
      'The analysis contains no requirements or assumptions to save.',
    );
  }

  const requirements: ProjectRequirement[] = input.requirements.map((item) => ({
    id: item.id,
    text: item.text,
    provenance: 'ai_proposed',
    status: 'proposed',
    referenceIds: [],
    createdAt: context.now,
    updatedAt: context.now,
    ...(item.rationale ? { rationale: item.rationale } : {}),
  }));

  const assumptions: ProjectBrief['assumptions'] = input.assumptions.map((item) => ({
    id: item.id,
    statement: item.statement,
    provenance: 'ai_proposed',
    status: 'unconfirmed',
    relatedRequirementIds: [],
    createdAt: context.now,
    ...(item.rationale ? { rationale: item.rationale } : {}),
  }));

  return commitProjectChange(project, context, {
    requirements: [...project.requirements, ...requirements],
    assumptions: [...project.assumptions, ...assumptions],
  });
}

export interface AddAiGapAnalysisQuestionsInput {
  questions: Array<{
    id: string;
    prompt: string;
    whyItMatters: string;
    responseType: ClarificationQuestion['responseType'];
    priority: ClarificationQuestion['priority'];
    options: Array<{
      id: string;
      label: string;
      description?: string;
      tradeoffs: string[];
    }>;
    recommendedOptionId?: string;
    relatedRequirementIds: string[];
  }>;
}

/**
 * Saves one validated gap-analysis batch as open questions for user review.
 * The AI cannot answer, skip, defer, or decide its own questions.
 */
export function addAiGapAnalysisQuestions(
  projectInput: ProjectBrief,
  input: AddAiGapAnalysisQuestionsInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'ai');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  if (input.questions.length === 0 || input.questions.length > MAX_QUESTIONS_PER_GAP_ANALYSIS) {
    throw new DomainCommandError(
      'invalid_transition',
      `A gap-analysis batch must contain between 1 and ${MAX_QUESTIONS_PER_GAP_ANALYSIS} questions.`,
    );
  }

  const prompts: string[] = project.questions.map((question) => question.prompt);

  for (const question of input.questions) {
    if (prompts.some((prompt) => areDuplicateQuestionPrompts(prompt, question.prompt))) {
      throw new DomainCommandError(
        'invalid_transition',
        'The gap-analysis batch contains a question that duplicates an existing or earlier question.',
      );
    }

    prompts.push(question.prompt);
  }

  const questions: ClarificationQuestion[] = input.questions.map((item) => ({
    id: item.id,
    prompt: item.prompt,
    whyItMatters: item.whyItMatters,
    responseType: item.responseType,
    status: 'open',
    priority: item.priority,
    options: item.options,
    ...(item.recommendedOptionId ? { recommendedOptionId: item.recommendedOptionId } : {}),
    relatedRequirementIds: item.relatedRequirementIds,
    createdAt: context.now,
  }));

  return commitProjectChange(project, context, {
    questions: [...project.questions, ...questions],
  });
}

export interface AddAiConsistencyFindingsInput {
  findings: Array<{
    id: string;
    fingerprint: string;
    category: ProjectBrief['consistencyFindings'][number]['category'];
    severity: ProjectBrief['consistencyFindings'][number]['severity'];
    title: string;
    explanation: string;
    suggestedResolution: string;
    entityRefs: ProjectBrief['consistencyFindings'][number]['entityRefs'];
  }>;
}

/** Persists model findings only as open items after an explicit user save action. */
export function addAiConsistencyFindings(
  projectInput: ProjectBrief,
  input: AddAiConsistencyFindingsInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'ai');
  const project = parseProjectBrief(projectInput);
  validateContext(project, context);

  if (input.findings.length === 0 || input.findings.length > 20) {
    throw new DomainCommandError(
      'invalid_transition',
      'A consistency report must contain between 1 and 20 findings.',
    );
  }

  const fingerprints = new Set(project.consistencyFindings.map((finding) => finding.fingerprint));

  for (const finding of input.findings) {
    if (fingerprints.has(finding.fingerprint)) {
      throw new DomainCommandError(
        'invalid_transition',
        'The consistency report contains an existing or duplicate finding.',
      );
    }
    fingerprints.add(finding.fingerprint);
  }

  const findings: ProjectBrief['consistencyFindings'] = input.findings.map((item) => ({
    ...item,
    status: 'open',
    createdAt: context.now,
    updatedAt: context.now,
  }));

  return commitProjectChange(project, context, {
    consistencyFindings: [...project.consistencyFindings, ...findings],
  });
}

function findConsistencyFinding(project: ProjectBrief, findingId: string) {
  const finding = project.consistencyFindings.find((item) => item.id === findingId);

  if (!finding) {
    throw new DomainCommandError(
      'entity_not_found',
      'Consistency finding "' + findingId + '" was not found.',
    );
  }

  return finding;
}

/** Resolving a finding is a user assertion accompanied by an explanation. */
export function resolveConsistencyFinding(
  projectInput: ProjectBrief,
  findingId: string,
  resolutionNote: string,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const finding = findConsistencyFinding(project, findingId);
  const note = resolutionNote.trim();

  if (finding.status === 'resolved') {
    throw new DomainCommandError(
      'invalid_transition',
      'This consistency finding has already been resolved.',
    );
  }
  if (!note || note.length > 3_000) {
    throw new DomainCommandError(
      'invalid_transition',
      'Enter a resolution note between 1 and 3,000 characters.',
    );
  }

  return commitProjectChange(project, context, {
    consistencyFindings: project.consistencyFindings.map((item) =>
      item.id === findingId
        ? { ...item, status: 'resolved' as const, reviewNote: note, updatedAt: context.now }
        : item,
    ),
  });
}

/** Deferral records that the user has intentionally postponed a finding. */
export function deferConsistencyFinding(
  projectInput: ProjectBrief,
  findingId: string,
  reviewNote: string | undefined,
  context: DomainCommandContext,
): ProjectBrief {
  requireActor(context, 'user');
  const project = parseProjectBrief(projectInput);
  const finding = findConsistencyFinding(project, findingId);
  const note = reviewNote?.trim();

  if (finding.status !== 'open') {
    throw new DomainCommandError(
      'invalid_transition',
      'Only an open consistency finding can be deferred.',
    );
  }
  if (note && note.length > 3_000) {
    throw new DomainCommandError(
      'invalid_transition',
      'The deferral note cannot exceed 3,000 characters.',
    );
  }

  return commitProjectChange(project, context, {
    consistencyFindings: project.consistencyFindings.map((item) =>
      item.id === findingId
        ? {
            ...item,
            status: 'deferred' as const,
            ...(note ? { reviewNote: note } : {}),
            updatedAt: context.now,
          }
        : item,
    ),
  });
}
