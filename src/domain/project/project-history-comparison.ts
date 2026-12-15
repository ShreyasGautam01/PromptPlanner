import type { ProjectBrief } from './project.schema';
import type { ProjectRevisionHistoryEntry } from './project-history';

export type ProjectRevisionEntityCollection =
  | 'sections'
  | 'requirements'
  | 'questions'
  | 'decisions'
  | 'consistencyFindings'
  | 'assumptions'
  | 'references';

export type ProjectRevisionEntityChangeType = 'added' | 'removed' | 'updated';

export interface ProjectRevisionFieldChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface ProjectRevisionEntityChange {
  collection: ProjectRevisionEntityCollection;
  collectionLabel: string;
  entityId: string;
  label: string;
  changeType: ProjectRevisionEntityChangeType;
  changedFields: string[];
}

export interface ProjectRevisionComparison {
  projectId: string;
  fromRevision: number;
  toRevision: number;
  projectChanges: ProjectRevisionFieldChange[];
  entityChanges: ProjectRevisionEntityChange[];
  counts: {
    added: number;
    removed: number;
    updated: number;
  };
  hasChanges: boolean;
}

export class ProjectRevisionComparisonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectRevisionComparisonError';
  }
}

type DiffableEntity = {
  id: string;
  [key: string]: unknown;
};

interface CollectionDefinition {
  key: ProjectRevisionEntityCollection;
  label: string;
  fieldLabels: Record<string, string>;
  getLabel: (record: DiffableEntity) => string;
}

const volatileFields = new Set(['createdAt', 'updatedAt', 'decidedAt', 'answeredAt']);

const projectFieldLabels: Record<string, string> = {
  title: 'Project title',
  summary: 'Project summary',
  originalRequest: 'Original request',
  workflowMode: 'Workflow mode',
  taskCategory: 'Task category',
  archivedAt: 'Archive state',
};

const collectionDefinitions: CollectionDefinition[] = [
  {
    key: 'sections',
    label: 'Brief sections',
    fieldLabels: {
      key: 'Section key',
      title: 'Title',
      description: 'Description',
      content: 'Content',
      agentExportTarget: 'Agent export purpose',
      status: 'Status',
      order: 'Order',
    },
    getLabel: (record) => readText(record, 'title', 'Untitled section'),
  },
  {
    key: 'requirements',
    label: 'Requirements',
    fieldLabels: {
      text: 'Requirement text',
      originalText: 'Original wording',
      provenance: 'Provenance',
      status: 'Approval status',
      sectionId: 'Linked section',
      questionId: 'Linked clarification',
      decisionId: 'Linked decision',
      referenceIds: 'Linked references',
      rationale: 'Rationale',
    },
    getLabel: (record) => readText(record, 'text', 'Untitled requirement'),
  },
  {
    key: 'questions',
    label: 'Clarifications',
    fieldLabels: {
      prompt: 'Question',
      whyItMatters: 'Why it matters',
      responseType: 'Response type',
      status: 'Answer status',
      priority: 'Priority',
      options: 'Options',
      recommendedOptionId: 'Recommended option',
      response: 'User response',
      relatedRequirementIds: 'Related requirements',
    },
    getLabel: (record) => readText(record, 'prompt', 'Untitled clarification'),
  },
  {
    key: 'decisions',
    label: 'Decisions',
    fieldLabels: {
      question: 'Decision question',
      context: 'Context',
      status: 'Decision status',
      options: 'Options',
      recommendedOptionId: 'Recommended option',
      selectedOptionId: 'Selected option',
      customSelection: 'Custom selection',
      rationale: 'Rationale',
      relatedRequirementIds: 'Related requirements',
    },
    getLabel: (record) => readText(record, 'question', 'Untitled decision'),
  },
  {
    key: 'consistencyFindings',
    label: 'Consistency findings',
    fieldLabels: {
      category: 'Category',
      severity: 'Severity',
      title: 'Finding title',
      explanation: 'Explanation',
      suggestedResolution: 'Suggested resolution',
      entityRefs: 'Linked records',
      status: 'Review status',
      reviewNote: 'Review note',
    },
    getLabel: (record) => readText(record, 'title', 'Untitled finding'),
  },
  {
    key: 'assumptions',
    label: 'Assumptions',
    fieldLabels: {
      statement: 'Assumption',
      rationale: 'Rationale',
      provenance: 'Provenance',
      status: 'Confirmation status',
      relatedRequirementIds: 'Related requirements',
    },
    getLabel: (record) => readText(record, 'statement', 'Untitled assumption'),
  },
  {
    key: 'references',
    label: 'References',
    fieldLabels: {
      label: 'Reference label',
      description: 'Description',
      kind: 'Reference type',
      url: 'URL',
      fileName: 'File name',
      mimeType: 'MIME type',
      sizeBytes: 'File size',
      note: 'Note',
    },
    getLabel: (record) => readText(record, 'label', 'Untitled reference'),
  },
];

function readText(record: DiffableEntity, key: string, fallback: string): string {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableValue);
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(record)
        .filter(([key]) => !volatileFields.has(key))
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stableValue(item)]),
    );
  }

  return value;
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(stableValue(left)) === JSON.stringify(stableValue(right));
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return 'Not set';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function fieldLabel(definition: CollectionDefinition, field: string): string {
  const fallback = field
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (character) => character.toUpperCase());
  return definition.fieldLabels[field] ?? fallback;
}

function compareProjectFields(
  before: ProjectBrief,
  after: ProjectBrief,
): ProjectRevisionFieldChange[] {
  return Object.entries(projectFieldLabels)
    .filter(([field]) =>
      !valuesEqual(
        before[field as keyof ProjectBrief],
        after[field as keyof ProjectBrief],
      ),
    )
    .map(([field, label]) => ({
      field,
      label,
      before: displayValue(before[field as keyof ProjectBrief]),
      after: displayValue(after[field as keyof ProjectBrief]),
    }));
}

function compareCollection(
  before: ProjectBrief,
  after: ProjectBrief,
  definition: CollectionDefinition,
): ProjectRevisionEntityChange[] {
  const beforeRecords = before[definition.key] as unknown as DiffableEntity[];
  const afterRecords = after[definition.key] as unknown as DiffableEntity[];
  const beforeById = new Map(beforeRecords.map((record) => [record.id, record]));
  const afterById = new Map(afterRecords.map((record) => [record.id, record]));
  const changes: ProjectRevisionEntityChange[] = [];

  for (const previous of beforeRecords) {
    const current = afterById.get(previous.id);
    if (!current) {
      changes.push({
        collection: definition.key,
        collectionLabel: definition.label,
        entityId: previous.id,
        label: definition.getLabel(previous),
        changeType: 'removed',
        changedFields: ['Entire record'],
      });
      continue;
    }

    const changedFields = [...new Set([...Object.keys(previous), ...Object.keys(current)])]
      .filter((field) => field !== 'id' && !volatileFields.has(field))
      .filter((field) => !valuesEqual(previous[field], current[field]))
      .map((field) => fieldLabel(definition, field));

    if (changedFields.length > 0) {
      changes.push({
        collection: definition.key,
        collectionLabel: definition.label,
        entityId: current.id,
        label: definition.getLabel(current),
        changeType: 'updated',
        changedFields,
      });
    }
  }

  for (const current of afterRecords) {
    if (!beforeById.has(current.id)) {
      changes.push({
        collection: definition.key,
        collectionLabel: definition.label,
        entityId: current.id,
        label: definition.getLabel(current),
        changeType: 'added',
        changedFields: ['Entire record'],
      });
    }
  }

  return changes;
}

/**
 * Compare two validated snapshots from one project without mutating either
 * snapshot or consulting the current ProjectBrief.
 */
export function compareProjectRevisionEntries(
  from: ProjectRevisionHistoryEntry,
  to: ProjectRevisionHistoryEntry,
): ProjectRevisionComparison {
  if (from.projectId !== to.projectId) {
    throw new ProjectRevisionComparisonError(
      'Revision snapshots must belong to the same project.',
    );
  }
  if (from.revision >= to.revision) {
    throw new ProjectRevisionComparisonError(
      'The later snapshot must have a higher revision number than the earlier snapshot.',
    );
  }

  const projectChanges = compareProjectFields(from.snapshot, to.snapshot);
  const entityChanges = collectionDefinitions.flatMap((definition) =>
    compareCollection(from.snapshot, to.snapshot, definition),
  );
  const counts = entityChanges.reduce(
    (current, change) => {
      current[change.changeType] += 1;
      return current;
    },
    { added: 0, removed: 0, updated: 0 },
  );

  return {
    projectId: from.projectId,
    fromRevision: from.revision,
    toRevision: to.revision,
    projectChanges,
    entityChanges,
    counts,
    hasChanges: projectChanges.length > 0 || entityChanges.length > 0,
  };
}
