import { describe, expect, it } from 'vitest';
import {
  createProjectFromMarkdown,
  MAX_IMPORTED_MARKDOWN_SECTIONS,
  MAX_MARKDOWN_IMPORT_CHARACTERS,
  MAX_MARKDOWN_IMPORT_BYTES,
} from './import-markdown';

const importedAt = '2026-12-15T10:00:00.000Z';

function importMarkdown(markdown: string, fileName = 'notes.md') {
  return createProjectFromMarkdown(markdown, {
    projectId: 'markdown-project',
    importedAt,
    fileName,
    newSectionId: (index) => 'markdown-section-' + index,
  });
}

describe('createProjectFromMarkdown', () => {
  it('preserves the exact source Markdown and derives a title from its H1', () => {
    const markdown = '# Study planner\r\n\r\nA local-first planner.\r\n';

    const project = importMarkdown(markdown);

    expect(project.originalRequest).toBe(markdown);
    expect(project.title).toBe('Study planner');
    expect(project.workflowMode).toBe('deep_planning');
    expect(project.taskCategory).toBe('general');
  });

  it('converts Markdown headings into editable sections without inventing requirements', () => {
    const markdown = [
      '# Study planner',
      '',
      'Opening context.',
      '',
      '## Goals',
      '',
      'Organize revision sessions.',
      '',
      '### Scheduling',
      '',
      'Allow weekly schedules.',
      '',
      '## Constraints',
      '',
      'Work offline.',
    ].join('\n');

    const project = importMarkdown(markdown);

    expect(project.sections.map((section) => section.title)).toEqual([
      'Study planner',
      'Study planner / Goals',
      'Study planner / Goals / Scheduling',
      'Study planner / Constraints',
    ]);
    expect(project.sections[0]?.content).toContain('Opening context.');
    expect(project.sections[2]?.content).toContain('Allow weekly schedules.');
    expect(project.requirements).toEqual([]);
    expect(project.decisions).toEqual([]);
    expect(project.assumptions).toEqual([]);
    expect(project.questions).toEqual([]);
    expect(project.sections.every((section) => section.agentExportTarget === 'none')).toBe(true);
    expect(project.sections.every((section) => section.status === 'in_progress')).toBe(true);
  });

  it('does not interpret Markdown-looking headings inside fenced code blocks', () => {
    const markdown = [
      '# Example',
      '',
      '```md',
      '## This is code, not a section',
      '```',
      '',
      '## Actual section',
      'Body.',
    ].join('\n');

    const project = importMarkdown(markdown);

    expect(project.sections.map((section) => section.title)).toEqual([
      'Example',
      'Example / Actual section',
    ]);
    expect(project.sections[0]?.content).toContain('## This is code, not a section');
  });

  it('uses the filename when no H1 exists and disambiguates repeated headings', () => {
    const project = importMarkdown('## Scope\nA\n\n## Scope\nB', 'legacy-notes.markdown');

    expect(project.title).toBe('legacy-notes');
    expect(project.sections.map((section) => section.key)).toEqual(['scope', 'scope-2']);
  });

  it('does not create an empty preamble section when the document starts with a heading', () => {
    const project = importMarkdown('# Title\n\n## Scope\nContent');

    expect(project.sections.map((section) => section.title)).toEqual(['Title', 'Title / Scope']);
  });

  it('splits large section bodies at the schema content limit', () => {
    const body = 'a'.repeat(50_010);
    const project = importMarkdown('# Large document\n\n' + body);

    expect(project.sections).toHaveLength(2);
    expect(project.sections[0]?.content).toHaveLength(50_000);
    expect(project.sections[1]?.title).toContain('continued 2');
    expect(
      (project.sections[0]?.content?.length ?? 0) + (project.sections[1]?.content?.length ?? 0),
    ).toBe(body.length);
  });

  it('keeps heading-looking lines with no title as ordinary content', () => {
    const project = importMarkdown('# Title\n\n##    \nThis line stays in the title section.');

    expect(project.sections).toHaveLength(1);
    expect(project.sections[0]?.content).toContain('##');
    expect(project.sections[0]?.content).toContain('This line stays in the title section.');
  });

  it('never creates a derived section body larger than the schema limit at a newline boundary', () => {
    const body = 'a'.repeat(50_000) + '\n' + 'b'.repeat(10);
    const project = importMarkdown('# Boundary test\n\n' + body);

    expect(project.sections).toHaveLength(2);
    expect(project.sections.every((section) => (section.content?.length ?? 0) <= 50_000)).toBe(
      true,
    );
    expect(
      project.sections.reduce((total, section) => total + (section.content?.length ?? 0), 0),
    ).toBe(body.length);
  });

  it('limits derived section count while retaining the complete original Markdown', () => {
    const markdown = Array.from(
      { length: MAX_IMPORTED_MARKDOWN_SECTIONS + 5 },
      (_, index) => '## Section ' + index + '\n\nBody ' + index,
    ).join('\n\n');
    const project = importMarkdown(markdown);

    expect(project.sections).toHaveLength(MAX_IMPORTED_MARKDOWN_SECTIONS);
    expect(project.originalRequest).toBe(markdown);
  });

  it('rejects empty and oversized Markdown', () => {
    expect(() => importMarkdown('  \n\t')).toThrow(/empty/i);
    expect(() => importMarkdown('x'.repeat(MAX_MARKDOWN_IMPORT_CHARACTERS + 1))).toThrow(
      /100,000-character/i,
    );
    expect(MAX_MARKDOWN_IMPORT_BYTES).toBe(1024 * 1024);
  });

  it('rejects invalid import identity and timestamps', () => {
    expect(() =>
      createProjectFromMarkdown('# Title', {
        projectId: '',
        importedAt,
        fileName: 'notes.md',
        newSectionId: (index) => 'section-' + index,
      }),
    ).toThrow(/project id/i);

    expect(() =>
      createProjectFromMarkdown('# Title', {
        projectId: 'valid-id',
        importedAt: 'not-a-date',
        fileName: 'notes.md',
        newSectionId: (index) => 'section-' + index,
      }),
    ).toThrow(/ISO date-time/i);
  });
});
