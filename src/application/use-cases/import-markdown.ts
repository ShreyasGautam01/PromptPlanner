import { createProject } from '../../domain/project/project.lifecycle';
import {
  parseProjectBrief,
  type ProjectBrief,
  type ProjectSection,
} from '../../domain/project/project.schema';

export const MAX_MARKDOWN_IMPORT_BYTES = 1024 * 1024;
export const MAX_MARKDOWN_IMPORT_CHARACTERS = 100_000;
export const MAX_IMPORTED_MARKDOWN_SECTIONS = 100;
const MAX_SECTION_CONTENT_CHARACTERS = 50_000;

export interface MarkdownImportOptions {
  projectId: string;
  importedAt: string;
  fileName: string;
  newSectionId: (index: number) => string;
}

interface MarkdownSectionDraft {
  title: string;
  content: string;
}

interface Heading {
  level: number;
  title: string;
}

function deriveTitle(markdown: string, fileName: string): string {
  let isInsideFence = false;
  let fenceCharacter = '';
  let fenceLength = 0;

  for (const line of markdown.split(/\r\n|\n|\r/)) {
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);

    if (fence) {
      if (!isInsideFence) {
        isInsideFence = true;
        fenceCharacter = fence[1][0] ?? '';
        fenceLength = fence[1].length;
      } else if (
        fence[1][0] === fenceCharacter &&
        fence[1].length >= fenceLength &&
        /^ {0,3}(`{3,}|~{3,})[ \t]*$/.test(line)
      ) {
        isInsideFence = false;
      }
      continue;
    }

    if (isInsideFence) {
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/);
    const headingTitle = heading?.[2].trim();
    if (heading && heading[1].length === 1 && headingTitle) {
      return headingTitle.slice(0, 160);
    }
  }

  const baseName = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  const withoutExtension = baseName.replace(/\.(?:md|markdown)$/i, '').trim();
  return (withoutExtension || 'Imported Markdown').slice(0, 160);
}

function splitSectionContent(content: string, maximumLength: number): string[] {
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

function extractMarkdownSectionDrafts(markdown: string): MarkdownSectionDraft[] {
  const lines = markdown.split(/\r\n|\n|\r/);
  const drafts: MarkdownSectionDraft[] = [];
  const headingStack: Heading[] = [];
  let currentTitle = 'Imported content';
  let currentLines: string[] = [];
  let hasSeenHeading = false;
  let fenceCharacter = '';
  let fenceLength = 0;

  const flushCurrent = () => {
    const content = currentLines.join('\n').replace(/^(?:[ \\t]*\\n)+|(?:\\n[ \\t]*)+$/g, '');
    if (content.trim().length > 0 || hasSeenHeading) {
      drafts.push({ title: currentTitle, content });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);

    if (fence) {
      currentLines.push(line);
      if (!fenceCharacter) {
        fenceCharacter = fence[1][0] ?? '';
        fenceLength = fence[1].length;
      } else if (
        fence[1][0] === fenceCharacter &&
        fence[1].length >= fenceLength &&
        /^ {0,3}(`{3,}|~{3,})[ \t]*$/.test(line)
      ) {
        fenceCharacter = '';
        fenceLength = 0;
      }
      continue;
    }

    if (fenceCharacter) {
      currentLines.push(line);
      continue;
    }

    const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/);
    const headingTitle = heading?.[2].trim();
    if (!heading || !headingTitle) {
      currentLines.push(line);
      continue;
    }

    flushCurrent();
    hasSeenHeading = true;
    const level = heading[1].length;
    const parentIndex = headingStack.findIndex((item) => item.level >= level);
    if (parentIndex >= 0) {
      headingStack.length = parentIndex;
    }
    headingStack.push({ level, title: headingTitle });
    currentTitle = headingStack.map((item) => item.title).join(' / ').slice(0, 160);
  }

  flushCurrent();

  if (drafts.length === 0) {
    return [{ title: 'Imported Markdown', content: markdown }];
  }

  const expanded = drafts.flatMap((draft) => {
    const chunks = splitSectionContent(draft.content, MAX_SECTION_CONTENT_CHARACTERS);
    return chunks.map((content, index) => ({
      title:
        index === 0
          ? draft.title
          : (draft.title.slice(0, 145).trimEnd() || 'Imported content') +
            ' (continued ' +
            (index + 1) +
            ')',
      content,
    }));
  });

  return expanded.slice(0, MAX_IMPORTED_MARKDOWN_SECTIONS);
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

/**
 * Import Markdown as an editable starting point, not as approved requirements.
 * The exact decoded document is retained in originalRequest. Recognized
 * headings become ordinary brief sections, while requirements, decisions,
 * assumptions, and AI provenance remain empty.
 */
export function createProjectFromMarkdown(
  markdown: string,
  options: MarkdownImportOptions,
): ProjectBrief {
  if (!markdown.trim()) {
    throw new Error('The Markdown file is empty.');
  }

  if (markdown.length > MAX_MARKDOWN_IMPORT_CHARACTERS) {
    throw new Error('The Markdown content exceeds the 100,000-character project limit.');
  }

  if (!Number.isFinite(Date.parse(options.importedAt)) || !options.importedAt.includes('T')) {
    throw new Error('The import timestamp must be a valid ISO date-time.');
  }

  if (!options.projectId.trim() || options.projectId.length > 128) {
    throw new Error('A valid new project ID is required.');
  }

  const title = deriveTitle(markdown, options.fileName);
  const project = createProject(
    {
      id: options.projectId,
      title,
      originalRequest: markdown,
      workflowMode: 'deep_planning',
      taskCategory: 'general',
    },
    { actor: 'user', now: options.importedAt },
  );

  const keys = new Set<string>();
  const sections: ProjectSection[] = extractMarkdownSectionDrafts(markdown).map(
    (draft, index) => ({
      id: options.newSectionId(index),
      key: createSectionKey(draft.title, keys),
      title: draft.title,
      content: draft.content,
      agentExportTarget: 'none',
      status: 'in_progress',
      order: index,
    }),
  );

  return parseProjectBrief({ ...project, sections });
}
