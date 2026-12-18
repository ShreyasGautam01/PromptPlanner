import { describe, expect, it } from 'vitest';
import {
  appendProjectStarterTemplate,
  getProjectStarterTemplate,
  PROJECT_STARTER_TEMPLATES,
} from './project-templates';

describe('project starter templates', () => {
  it('provides one editable outline for each planned non-software category', () => {
    expect(PROJECT_STARTER_TEMPLATES.map((template) => template.category)).toEqual([
      'research',
      'writing',
      'data_analysis',
      'debugging',
      'learning',
      'business',
    ]);

    for (const template of PROJECT_STARTER_TEMPLATES) {
      expect(template.label.trim()).not.toBe('');
      expect(template.description.trim()).not.toBe('');
      expect(template.content.trim()).not.toBe('');
      expect(template.content).toContain('[');
    }
  });

  it.each(PROJECT_STARTER_TEMPLATES)('looks up the $category template', (template) => {
    expect(getProjectStarterTemplate(template.category)).toEqual(template);
  });

  it('does not provide a template for categories without a starter outline', () => {
    expect(getProjectStarterTemplate('general')).toBeUndefined();
    expect(getProjectStarterTemplate('software')).toBeUndefined();
    expect(getProjectStarterTemplate('unknown')).toBeUndefined();
  });

  it('provides a business brief that distinguishes fixed constraints from flexible preferences', () => {
    const template = getProjectStarterTemplate('business');

    expect(template).toBeDefined();
    expect(template?.content).toContain('Budget and resources:');
    expect(template?.content).toContain('non-negotiable limits');
    expect(template?.content).toContain('fixed');
    expect(template?.content).toContain('preferences are flexible');
    expect(template?.content).toContain('observable indicators');
  });

  it('appends the outline without changing existing wording', () => {
    const template = PROJECT_STARTER_TEMPLATES[0]!;
    const original = '  My original request stays exactly as written.  ';

    expect(appendProjectStarterTemplate(original, template)).toBe(
      original + '\n\n' + template.content,
    );
  });

  it('uses a single blank line boundary when the request already ends with a newline', () => {
    const template = PROJECT_STARTER_TEMPLATES[0]!;

    expect(appendProjectStarterTemplate('Existing request\n', template)).toBe(
      'Existing request\n\n' + template.content,
    );
  });

  it('uses the outline directly when there is no existing request', () => {
    const template = PROJECT_STARTER_TEMPLATES[0]!;

    expect(appendProjectStarterTemplate('', template)).toBe(template.content);
  });
});
