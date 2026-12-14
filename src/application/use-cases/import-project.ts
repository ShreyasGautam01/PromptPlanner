import { migrateProjectBrief } from '../../domain/project/project.migrations';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';

export const MAX_PROJECT_BACKUP_BYTES = 2 * 1024 * 1024;

export interface ImportProjectOptions {
  newProjectId: string;
  importedAt: string;
}

/**
 * Validate and migrate an untrusted backup, then create a distinct active copy.
 * The project ID, timestamps, revision, archive state, and export history are
 * reset so importing cannot overwrite an existing project or claim old exports
 * belong to the new copy. All internal entity IDs and references are preserved.
 */
export function createImportedProject(
  input: unknown,
  options: ImportProjectOptions,
): ProjectBrief {
  const source = migrateProjectBrief(input);
  const timestamp = options.importedAt;

  if (!Number.isFinite(Date.parse(timestamp)) || !timestamp.includes('T')) {
    throw new Error('The import timestamp must be a valid ISO date-time.');
  }

  if (!options.newProjectId.trim() || options.newProjectId.length > 128) {
    throw new Error('A valid new project ID is required.');
  }

  const suffix = ' (imported)';
  const title = source.title.endsWith(suffix)
    ? source.title
    : source.title.slice(0, 160 - suffix.length).trimEnd() + suffix;

  return parseProjectBrief({
    ...source,
    id: options.newProjectId,
    title,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: undefined,
    revision: 1,
    exportHistory: [],
  });
}
