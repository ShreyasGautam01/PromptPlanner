import {
  createProjectFromDocument,
  MAX_DOCUMENT_IMPORT_BYTES,
  MAX_DOCUMENT_IMPORT_CHARACTERS,
  MAX_IMPORTED_DOCUMENT_SECTIONS,
  type DocumentImportOptions,
  type ImportedSectionDraft,
} from './import-document';

export const MAX_MARKDOWN_IMPORT_BYTES = MAX_DOCUMENT_IMPORT_BYTES;
export const MAX_MARKDOWN_IMPORT_CHARACTERS = MAX_DOCUMENT_IMPORT_CHARACTERS;
export const MAX_IMPORTED_MARKDOWN_SECTIONS = MAX_IMPORTED_DOCUMENT_SECTIONS;

export interface MarkdownImportOptions extends DocumentImportOptions {
  fileName: string;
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

function extractMarkdownSectionDrafts(markdown: string): ImportedSectionDraft[] {
  const lines = markdown.split(/\r\n|\n|\r/);
  const drafts: ImportedSectionDraft[] = [];
  const headingStack: Heading[] = [];
  let currentTitle = 'Imported content';
  let currentLines: string[] = [];
  let hasSeenHeading = false;
  let fenceCharacter = '';
  let fenceLength = 0;

  const flushCurrent = () => {
    const content = currentLines.join('\n').replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '');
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
    currentTitle = headingStack
      .map((item) => item.title)
      .join(' / ')
      .slice(0, 160);
  }

  flushCurrent();

  if (drafts.length === 0) {
    return [{ title: 'Imported Markdown', content: markdown }];
  }

  return drafts;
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
): ReturnType<typeof createProjectFromDocument> {
  return createProjectFromDocument(
    markdown,
    deriveTitle(markdown, options.fileName),
    extractMarkdownSectionDrafts(markdown),
    options,
  );
}
