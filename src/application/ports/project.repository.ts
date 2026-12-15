import type { ProjectHistoryRecord, ProjectExportHistoryEntry } from '../../domain/project/project-history';
import type { ProjectBrief } from '../../domain/project/project.schema';

export type ProjectRepositoryErrorCode =
  | 'storage_unavailable'
  | 'invalid_record'
  | 'stale_revision'
  | 'operation_failed';

export class ProjectRepositoryError extends Error {
  constructor(
    public readonly code: ProjectRepositoryErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProjectRepositoryError';
  }
}

/**
 * Application-facing persistence contract.
 *
 * Callers work with validated ProjectBrief and history records and must not
 * depend on IndexedDB, object stores, transactions, or browser-specific APIs.
 */
export interface ProjectRepository {
  list(): Promise<ProjectBrief[]>;
  get(projectId: string): Promise<ProjectBrief | null>;
  save(project: ProjectBrief): Promise<void>;
  delete(projectId: string): Promise<void>;
  listHistory(projectId: string): Promise<ProjectHistoryRecord[]>;
  recordExport(record: ProjectExportHistoryEntry): Promise<void>;
}
