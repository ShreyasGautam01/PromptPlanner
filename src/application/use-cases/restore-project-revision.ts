import {
  ProjectRevisionHistoryEntrySchema,
  type ProjectRevisionHistoryEntry,
} from '../../domain/project/project-history';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';

export interface RestoreProjectRevisionOptions {
  newProjectId: string;
  restoredAt: string;
}

/**
 * Create a separate active project from one saved revision snapshot.
 *
 * The source project and its history are never modified. The new project has
 * a fresh project ID, title suffix, timestamps, revision 1, and no inherited
 * export history. Internal entity IDs and references remain intact.
 */
export function createProjectCopyFromRevision(
  entryInput: ProjectRevisionHistoryEntry,
  options: RestoreProjectRevisionOptions,
): ProjectBrief {
  const entry = ProjectRevisionHistoryEntrySchema.parse(entryInput);
  const timestamp = options.restoredAt;

  if (!Number.isFinite(Date.parse(timestamp)) || !timestamp.includes('T')) {
    throw new Error('The restore timestamp must be a valid ISO date-time.');
  }

  const newProjectId = options.newProjectId.trim();
  if (!newProjectId || newProjectId.length > 128) {
    throw new Error('A valid new project ID is required.');
  }
  if (newProjectId === entry.projectId) {
    throw new Error('A restored copy must have a different project ID from its source.');
  }

  const suffix = ' (revision ' + entry.revision + ' copy)';
  const title = entry.snapshot.title.slice(0, 160 - suffix.length).trimEnd() + suffix;

  return parseProjectBrief({
    ...entry.snapshot,
    id: newProjectId,
    title,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: undefined,
    revision: 1,
    exportHistory: [],
  });
}
