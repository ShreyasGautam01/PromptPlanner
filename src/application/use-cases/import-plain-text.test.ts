import { describe, expect, it } from 'vitest';
import {
  createProjectFromPlainText,
  MAX_PLAIN_TEXT_IMPORT_BYTES,
  MAX_PLAIN_TEXT_IMPORT_CHARACTERS,
} from './import-plain-text';

const importedAt = '2026-12-15T10:00:00.000Z';

function importPlainText(plainText: string, fileName = 'notes.txt') {
  return createProjectFromPlainText(plainText, {
    projectId: 'plain-text-project',
    importedAt,
    fileName,
    newSectionId: (index) => 'plain-text-section-' + index,
  });
}

describe('createProjectFromPlainText', () => {
  it('preserves the exact source and derives the project title from the filename', () => {
    const plainText =
      '# This is a literal line\r\n\r\n## This is also literal text.\r\nKeep the original wording.\r\n';

    const project = importPlainText(plainText, 'C:\\imports\\study-notes.TXT');

    expect(project.title).toBe('study-notes');
    expect(project.originalRequest).toBe(plainText);
    expect(project.workflowMode).toBe('deep_planning');
    expect(project.taskCategory).toBe('general');
  });

  it('keeps the complete input in one ordinary editable section without parsing headings', () => {
    const plainText = '# Project\n\n## Requirements\nThe application should work offline.';

    const project = importPlainText(plainText, 'offline-planner.txt');

    expect(project.sections).toHaveLength(1);
    expect(project.sections[0]).toMatchObject({
      id: 'plain-text-section-0',
      key: 'offline-planner',
      title: 'offline-planner',
      content: plainText,
      status: 'in_progress',
      agentExportTarget: 'none',
    });
    expect(project.requirements).toEqual([]);
    expect(project.decisions).toEqual([]);
    expect(project.questions).toEqual([]);
    expect(project.assumptions).toEqual([]);
    expect(project.references).toEqual([]);
  });

  it('splits large plain text across schema-sized continuation sections without losing characters', () => {
    const plainText = 'a'.repeat(50_000) + '\n' + 'b'.repeat(10);

    const project = importPlainText(plainText, 'large-notes.txt');

    expect(project.sections).toHaveLength(2);
    expect(project.sections[0]?.content).toHaveLength(50_000);
    expect(project.sections[1]?.title).toBe('large-notes (continued 2)');
    expect(
      project.sections.reduce((combined, section) => combined + (section.content ?? ''), ''),
    ).toBe(plainText);
    expect(
      project.sections.every(
        (section) =>
          (section.content?.length ?? 0) <= 50_000 && section.agentExportTarget === 'none',
      ),
    ).toBe(true);
  });

  it('uses a safe fallback title when the filename has no usable stem', () => {
    const project = importPlainText('Some content.', '.txt');

    expect(project.title).toBe('Imported text');
    expect(project.sections[0]?.title).toBe('Imported text');
  });

  it('rejects empty and oversized text', () => {
    expect(() => importPlainText('  \n\t')).toThrow(/empty/i);
    expect(() => importPlainText('x'.repeat(MAX_PLAIN_TEXT_IMPORT_CHARACTERS + 1))).toThrow(
      /100,000-character/i,
    );
    expect(MAX_PLAIN_TEXT_IMPORT_BYTES).toBe(1024 * 1024);
  });

  it('rejects invalid project identity and import timestamps', () => {
    expect(() =>
      createProjectFromPlainText('Text', {
        projectId: '',
        importedAt,
        fileName: 'notes.txt',
        newSectionId: (index) => 'section-' + index,
      }),
    ).toThrow(/project id/i);

    expect(() =>
      createProjectFromPlainText('Text', {
        projectId: 'valid-id',
        importedAt: 'not-a-date',
        fileName: 'notes.txt',
        newSectionId: (index) => 'section-' + index,
      }),
    ).toThrow(/ISO date-time/i);
  });
});
