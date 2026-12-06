import { DomainCommandError, type DomainCommandContext } from './project.commands';
import {
  PROJECT_SCHEMA_VERSION,
  parseProjectBrief,
  type ProjectBrief,
  type TaskCategory,
  type WorkflowMode,
} from './project.schema';

export interface CreateProjectInput {
  id: string;
  originalRequest: string;
  workflowMode: WorkflowMode;
  title?: string;
  taskCategory?: TaskCategory;
}

function requireUser(context: DomainCommandContext): void {
  if (context.actor !== 'user') {
    throw new DomainCommandError(
      'actor_not_allowed',
      'This command requires actor "user", but received "' + context.actor + '".',
    );
  }
}

function validateNewTimestamp(context: DomainCommandContext): void {
  if (!Number.isFinite(Date.parse(context.now))) {
    throw new DomainCommandError('invalid_timestamp', 'The command timestamp is invalid.');
  }
}

function validateExistingProjectContext(
  project: ProjectBrief,
  context: DomainCommandContext,
): void {
  const now = Date.parse(context.now);

  if (!Number.isFinite(now) || !context.now.includes('T')) {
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

function deriveProjectTitle(originalRequest: string): string {
  const firstNonBlankLine = originalRequest
    .split(/\r?\n/)
    .find((line) => line.trim().length > 0)
    ?.trim();

  if (!firstNonBlankLine) {
    return 'Untitled project';
  }

  return firstNonBlankLine.length <= 80
    ? firstNonBlankLine
    : firstNonBlankLine.slice(0, 77).trimEnd() + '…';
}

function commitLifecycleChange(
  current: ProjectBrief,
  context: DomainCommandContext,
  patch: Partial<ProjectBrief>,
): ProjectBrief {
  validateExistingProjectContext(current, context);

  return parseProjectBrief({
    ...current,
    ...patch,
    originalRequest: current.originalRequest,
    revision: current.revision + 1,
    updatedAt: context.now,
  });
}

/** Create a project from exactly the text supplied by the user. */
export function createProject(
  input: CreateProjectInput,
  context: DomainCommandContext,
): ProjectBrief {
  requireUser(context);
  validateNewTimestamp(context);

  const project = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: input.id,
    title: input.title?.trim() || deriveProjectTitle(input.originalRequest),
    createdAt: context.now,
    updatedAt: context.now,
    revision: 1,
    workflowMode: input.workflowMode,
    taskCategory: input.taskCategory ?? 'general',
    originalRequest: input.originalRequest,
    sections: [],
    requirements: [],
    questions: [],
    decisions: [],
    consistencyFindings: [],
    assumptions: [],
    references: [],
    exportHistory: [],
  };

  return parseProjectBrief(project);
}

/** Rename a project without changing its stable ID or original request. */
export function renameProject(
  projectInput: ProjectBrief,
  title: string,
  context: DomainCommandContext,
): ProjectBrief {
  requireUser(context);
  const project = parseProjectBrief(projectInput);
  const nextTitle = title.trim();

  if (nextTitle === project.title) {
    return project;
  }

  return commitLifecycleChange(project, context, { title: nextTitle });
}

/** Archive a project; archived projects remain available for restoration. */
export function archiveProject(
  projectInput: ProjectBrief,
  context: DomainCommandContext,
): ProjectBrief {
  requireUser(context);
  const project = parseProjectBrief(projectInput);

  if (project.archivedAt) {
    throw new DomainCommandError('invalid_transition', 'This project is already archived.');
  }

  return commitLifecycleChange(project, context, { archivedAt: context.now });
}

/** Restore an archived project to the active project list. */
export function restoreProject(
  projectInput: ProjectBrief,
  context: DomainCommandContext,
): ProjectBrief {
  requireUser(context);
  const project = parseProjectBrief(projectInput);

  if (!project.archivedAt) {
    throw new DomainCommandError('invalid_transition', 'This project is not archived.');
  }

  return commitLifecycleChange(project, context, { archivedAt: undefined });
}
