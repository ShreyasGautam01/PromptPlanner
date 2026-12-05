import {
  parseProjectBrief,
  type ClarificationQuestion,
  type ProjectBrief,
  type ProjectRequirement,
  type QuestionResponse,
} from './project.schema';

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

  return commitProjectChange(
    project,
    context,
    { requirements: [...project.requirements, requirement] },
  );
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

  return commitProjectChange(
    project,
    context,
    { requirements: [...project.requirements, requirement] },
  );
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

  const allowedNextStatuses: Record<
    ProjectRequirement['status'],
    ProjectRequirement['status'][]
  > = {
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
    questions: project.questions.map((item) =>
      item.id === questionId ? updatedQuestion : item,
    ),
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
    questions: project.questions.map((item) =>
      item.id === questionId ? updatedQuestion : item,
    ),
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
    questions: project.questions.map((item) =>
      item.id === questionId ? updatedQuestion : item,
    ),
  });
}
