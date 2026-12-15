import {
  createProjectFromDocument,
  MAX_DOCUMENT_IMPORT_BYTES,
  MAX_DOCUMENT_IMPORT_CHARACTERS,
  type DocumentImportOptions,
  type ImportedSectionDraft,
} from './import-document';

export const MAX_PLAIN_TEXT_IMPORT_BYTES = MAX_DOCUMENT_IMPORT_BYTES;
export const MAX_PLAIN_TEXT_IMPORT_CHARACTERS = MAX_DOCUMENT_IMPORT_CHARACTERS;

export interface PlainTextImportOptions extends DocumentImportOptions {
  fileName: string;
}

function deriveTitle(fileName: string): string {
  const baseName = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  const withoutExtension = baseName.replace(/\.txt$/i, '').trim();
  return (withoutExtension || 'Imported text').slice(0, 160);
}

/**
 * Import a plain-text file as one editable section. Text is never interpreted
 * as Markdown headings, requirements, decisions, or other approved project data.
 */
export function createProjectFromPlainText(
  plainText: string,
  options: PlainTextImportOptions,
): ReturnType<typeof createProjectFromDocument> {
  const title = deriveTitle(options.fileName);
  const sections: ImportedSectionDraft[] = [{ title, content: plainText }];

  return createProjectFromDocument(plainText, title, sections, options);
}
