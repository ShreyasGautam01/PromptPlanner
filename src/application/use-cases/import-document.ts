import { createProject } from '../../domain/project/project.lifecycle';
import {
  parseProjectBrief,
  type ProjectBrief,
  type ProjectSection,
} from '../../domain/project/project.schema';

export const MAX_DOCUMENT_IMPORT_BYTES = 1024 * 1024;
export const MAX_DOCUMENT_IMPORT_CHARACTERS = 100_000;
export const MAX_IMPORTED_DOCUMENT_SECTIONS = 100;
export const MAX_IMPORTED_SECTION_CONTENT_CHARACTERS = 50_000;

export interface DocumentImportOptions {
  projectId: string;
  importedAt: string;
  newSectionId: (index: number) => string;
}

export interface ImportedSectionDraft {
  title: string;
  content: string;
}

function splitSectionContent(content: string): string[] {
  const maximumLength = MAX_IMPORTED_SECTION_CONTENT_CHARACTERS;
  if (content.length <= maximumLength) {
    return [content];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < content.length) {
    let end = Math.min(start + maximumLength, content.length);

    if (end < content.length) {
      const newline = content.lastIndexOf('\n', end - 1);
      if (newline > start) {
        end = newline + 1;
      }
    }

    chunks.push(content.slice(start, end));
    start = end;
  }

  return chunks;
}

function createSectionKey(title: string, existingKeys: Set<string>): string {
  const base =
    title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 56) || 'section';
  let candidate = /^[a-z]/.test(base) ? base : 'section-' + base;
  let suffix = 2;

  while (existingKeys.has(candidate)) {
    const ending = '-' + suffix++;
    candidate = base.slice(0, 64 - ending.length) + ending;
    if (!/^[a-z]/.test(candidate)) {
      candidate = 'section' + ending;
    }
  }

  existingKeys.add(candidate);
  return candidate;
}

function expandSectionDrafts(drafts: readonly ImportedSectionDraft[]): ImportedSectionDraft[] {
  return drafts
    .flatMap((draft) => {
      const chunks = splitSectionContent(draft.content);
      return chunks.map((content, index) => ({
        title:
          index === 0
            ? draft.title.slice(0, 160)
            : (draft.title.slice(0, 145).trimEnd() || 'Imported content') +
              ' (continued ' +
              (index + 1) +
              ')',
        content,
      }));
    })
    .slice(0, MAX_IMPORTED_DOCUMENT_SECTIONS);
}

/**
 * Build a new draft project from imported text and format-specific section
 * drafts. The complete source is retained verbatim; section text is editable
 * structure, never automatically accepted requirements or decisions.
 */
export function createProjectFromDocument(
  sourceText: string,
  titleInput: string,
  sectionDrafts: readonly ImportedSectionDraft[],
  options: DocumentImportOptions,
): ProjectBrief {
  if (!sourceText.trim()) {
    throw new Error('The imported document is empty.');
  }

  if (sourceText.length > MAX_DOCUMENT_IMPORT_CHARACTERS) {
    throw new Error('The imported document exceeds the 100,000-character project limit.');
  }

  if (!Number.isFinite(Date.parse(options.importedAt)) || !options.importedAt.includes('T')) {
    throw new Error('The import timestamp must be a valid ISO date-time.');
  }

  if (!options.projectId.trim() || options.projectId.length > 128) {
    throw new Error('A valid new project ID is required.');
  }

  const title = (titleInput.trim() || 'Imported document').slice(0, 160);
  const project = createProject(
    {
      id: options.projectId,
      title,
      originalRequest: sourceText,
      workflowMode: 'deep_planning',
      taskCategory: 'general',
    },
    { actor: 'user', now: options.importedAt },
  );

  const keys = new Set<string>();
  const sections: ProjectSection[] = expandSectionDrafts(sectionDrafts).map((draft, index) => ({
    id: options.newSectionId(index),
    key: createSectionKey(draft.title, keys),
    title: draft.title,
    content: draft.content,
    agentExportTarget: 'none',
    status: 'in_progress',
    order: index,
  }));

  return parseProjectBrief({ ...project, sections });
}
