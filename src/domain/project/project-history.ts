import * as z from 'zod';
import { ExportFormatSchema, ProjectBriefSchema, type ProjectBrief } from './project.schema';

export const ProjectRevisionChangedFieldSchema = z.enum([
  'initial',
  'baseline',
  'title',
  'summary',
  'workflow',
  'sections',
  'requirements',
  'clarifications',
  'decisions',
  'consistency',
  'assumptions',
  'references',
  'archive_state',
  'other',
]);

export const ProjectRevisionHistoryEntrySchema = z
  .object({
    id: z.string().min(1).max(320),
    projectId: z.string().min(1).max(128),
    kind: z.literal('revision'),
    revision: z.number().int().positive(),
    recordedAt: z.iso.datetime(),
    title: z.string().min(1).max(160),
    summary: z.string().min(1).max(800),
    changedFields: z.array(ProjectRevisionChangedFieldSchema).min(1).max(20),
    snapshot: ProjectBriefSchema,
  })
  .strict()
  .superRefine((entry, context) => {
    if (entry.snapshot.id !== entry.projectId) {
      context.addIssue({
        code: 'custom',
        path: ['snapshot', 'id'],
        message: 'The revision snapshot must belong to its history project.',
      });
    }
    if (entry.snapshot.revision !== entry.revision) {
      context.addIssue({
        code: 'custom',
        path: ['snapshot', 'revision'],
        message: 'The history revision must match its snapshot revision.',
      });
    }
  });

export const ProjectExportHistoryEntrySchema = z
  .object({
    id: z.string().min(1).max(320),
    projectId: z.string().min(1).max(128),
    kind: z.literal('export'),
    format: ExportFormatSchema,
    generatedAt: z.iso.datetime(),
    projectRevision: z.number().int().positive(),
    fileName: z.string().min(1).max(255).optional(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
  })
  .strict();

export const ProjectHistoryRecordSchema = z.discriminatedUnion('kind', [
  ProjectRevisionHistoryEntrySchema,
  ProjectExportHistoryEntrySchema,
]);

export type ProjectRevisionChangedField = z.infer<typeof ProjectRevisionChangedFieldSchema>;
export type ProjectRevisionHistoryEntry = z.infer<typeof ProjectRevisionHistoryEntrySchema>;
export type ProjectExportHistoryEntry = z.infer<typeof ProjectExportHistoryEntrySchema>;
export type ProjectHistoryRecord = z.infer<typeof ProjectHistoryRecordSchema>;
export type NewProjectExportHistoryEntry = Omit<
  ProjectExportHistoryEntry,
  'id' | 'kind' | 'generatedAt'
>;

const changedFieldLabels: Record<ProjectRevisionChangedField, string> = {
  initial: 'Initial snapshot',
  baseline: 'Existing-project baseline',
  title: 'Project title',
  summary: 'Project summary',
  workflow: 'Project settings',
  sections: 'Brief sections',
  requirements: 'Requirements',
  clarifications: 'Clarifications',
  decisions: 'Decisions',
  consistency: 'Consistency findings',
  assumptions: 'Assumptions',
  references: 'References',
  archive_state: 'Archive state',
  other: 'Other project metadata',
};

const watchedFields: Array<{
  field: Exclude<ProjectRevisionChangedField, 'initial'>;
  keys: Array<keyof ProjectBrief>;
}> = [
  { field: 'title', keys: ['title'] },
  { field: 'summary', keys: ['summary'] },
  { field: 'workflow', keys: ['workflowMode', 'taskCategory'] },
  { field: 'sections', keys: ['sections'] },
  { field: 'requirements', keys: ['requirements'] },
  { field: 'clarifications', keys: ['questions'] },
  { field: 'decisions', keys: ['decisions'] },
  { field: 'consistency', keys: ['consistencyFindings'] },
  { field: 'assumptions', keys: ['assumptions'] },
  { field: 'references', keys: ['references'] },
  { field: 'archive_state', keys: ['archivedAt'] },
];

function valuesDiffer(
  previous: ProjectBrief,
  next: ProjectBrief,
  keys: Array<keyof ProjectBrief>,
): boolean {
  return keys.some((key) => JSON.stringify(previous[key]) !== JSON.stringify(next[key]));
}

export function createProjectRevisionHistoryEntry(
  previous: ProjectBrief | null,
  next: ProjectBrief,
): ProjectRevisionHistoryEntry {
  const changedFields: ProjectRevisionChangedField[] = previous
    ? watchedFields
        .filter(({ keys }) => valuesDiffer(previous, next, keys))
        .map(({ field }) => field)
    : ['initial'];

  if (changedFields.length === 0) {
    changedFields.push('other');
  }

  const changedLabels = changedFields.map((field) => changedFieldLabels[field]);
  const summary = previous ? 'Updated ' + changedLabels.join(', ') : 'Initial project snapshot';

  return ProjectRevisionHistoryEntrySchema.parse({
    id: 'revision:' + next.id + ':' + next.revision,
    projectId: next.id,
    kind: 'revision',
    revision: next.revision,
    recordedAt: previous ? next.updatedAt : next.createdAt,
    title: next.title,
    summary,
    changedFields,
    snapshot: next,
  });
}

export function createProjectRevisionBaselineEntry(
  project: ProjectBrief,
): ProjectRevisionHistoryEntry {
  return ProjectRevisionHistoryEntrySchema.parse({
    id: projectRevisionHistoryId(project.id, project.revision),
    projectId: project.id,
    kind: 'revision',
    revision: project.revision,
    recordedAt: project.updatedAt,
    title: project.title,
    summary: 'Baseline snapshot — earlier revisions unavailable',
    changedFields: ['baseline'],
    snapshot: project,
  });
}

export function historyRecordTimestamp(record: ProjectHistoryRecord): string {
  return record.kind === 'revision' ? record.recordedAt : record.generatedAt;
}

export function projectRevisionHistoryId(projectId: string, revision: number): string {
  return 'revision:' + projectId + ':' + revision;
}
