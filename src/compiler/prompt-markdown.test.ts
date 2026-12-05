import { describe, expect, it } from 'vitest';
import { compilePromptMarkdown } from './prompt-markdown';
import {
  PROJECT_SCHEMA_VERSION,
  parseProjectBrief,
  type ProjectBrief,
} from '../domain/project/project.schema';

const timestamp = '2026-12-05T12:00:00.000Z';

function makeProject(): ProjectBrief {
  return parseProjectBrief({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: 'project-export',
    title: 'Study planner',
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 8,
    workflowMode: 'deep_planning',
    taskCategory: 'software',
    originalRequest:
      'Build a study planner.\nDo not change this request.\n```\nKeep the embedded fence.',
    summary: 'A local-first tool for organizing study work.',
    sections: [
      {
        id: 'section-not-applicable',
        key: 'legacy',
        title: 'Legacy integrations',
        content: 'This must not be exported.',
        status: 'not_applicable',
        order: 0,
      },
      {
        id: 'section-scope',
        key: 'scope',
        title: 'Scope and boundaries',
        description: 'The first useful release should stay focused.',
        content: 'Keep the first release small.\nDo not add cloud sync.',
        status: 'complete',
        order: 2,
      },
      {
        id: 'section-empty',
        key: 'empty',
        title: 'Empty section',
        status: 'in_progress',
        order: 1,
      },
      {
        id: 'section-objective',
        key: 'objective',
        title: 'Objective',
        content: 'Help students plan revision sessions.',
        status: 'in_progress',
        order: 1,
      },
    ],
    requirements: [
      {
        id: 'requirement-user',
        text: 'Users must be able to create study plans.',
        provenance: 'user',
        status: 'accepted',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-ai',
        text: 'The app should support keyboard-only navigation.',
        originalText: 'Support keyboard navigation.',
        provenance: 'ai_proposed',
        status: 'accepted',
        referenceIds: [],
        rationale: 'This improves accessibility.',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-derived',
        text: 'The first version stores projects locally.',
        provenance: 'derived_from_decision',
        status: 'accepted',
        decisionId: 'decision-approved',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-proposed',
        text: 'Consider recurring plans.',
        provenance: 'ai_proposed',
        status: 'proposed',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-deferred',
        text: 'Support importing calendar files.',
        provenance: 'user',
        status: 'deferred',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-rejected',
        text: 'Add a public social feed.',
        provenance: 'ai_proposed',
        status: 'rejected',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    questions: [
      {
        id: 'question-answered',
        prompt: 'Which platform should be supported first?',
        whyItMatters: 'This determines the initial interaction model.',
        responseType: 'single_choice',
        status: 'answered',
        priority: { impact: 5, uncertainty: 4, dependency: 4 },
        options: [
          { id: 'web', label: 'Web app', tradeoffs: ['No installation required'] },
          { id: 'mobile', label: 'Mobile app', tradeoffs: ['Native device features'] },
        ],
        response: {
          selectedOptionIds: ['web'],
          text: 'Start with desktop web.',
          answeredAt: timestamp,
        },
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
      {
        id: 'question-open',
        prompt: 'Should plans be shareable?',
        whyItMatters: 'Sharing affects data and permission design.',
        responseType: 'single_choice',
        status: 'open',
        priority: { impact: 4, uncertainty: 3, dependency: 2 },
        options: [
          { id: 'share-yes', label: 'Yes', tradeoffs: ['More collaboration work'] },
          { id: 'share-no', label: 'No', tradeoffs: ['Simpler initial scope'] },
        ],
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
      {
        id: 'question-deferred',
        prompt: 'Which calendar providers matter?',
        whyItMatters: 'This determines future integration scope.',
        responseType: 'free_text',
        status: 'deferred',
        priority: { impact: 3, uncertainty: 5, dependency: 2 },
        options: [],
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
      {
        id: 'question-skipped',
        prompt: 'Should there be a public profile?',
        whyItMatters: 'Profiles affect privacy and moderation.',
        responseType: 'single_choice',
        status: 'skipped',
        priority: { impact: 2, uncertainty: 2, dependency: 1 },
        options: [
          { id: 'profile-yes', label: 'Yes', tradeoffs: ['Public identity'] },
          { id: 'profile-no', label: 'No', tradeoffs: ['No public profile'] },
        ],
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
    ],
    decisions: [
      {
        id: 'decision-approved',
        question: 'Where should the first release store project data?',
        context: 'The first release should not require a backend.',
        status: 'decided',
        options: [
          {
            id: 'local',
            label: 'Browser storage',
            description: 'Store data in the current browser profile.',
            advantages: ['No hosted database'],
            disadvantages: ['No cross-device sync'],
          },
          {
            id: 'cloud',
            label: 'Cloud database',
            description: 'Store data on a remote service.',
            advantages: ['Cross-device sync'],
            disadvantages: ['Requires backend setup'],
          },
        ],
        selectedOptionId: 'local',
        rationale: 'Keep the first release local-first.',
        decidedAt: timestamp,
        relatedRequirementIds: [],
      },
      {
        id: 'decision-pending',
        question: 'Should users be able to collaborate?',
        context: 'Collaboration changes the permission and storage design.',
        status: 'pending',
        options: [
          {
            id: 'collab-yes',
            label: 'Collaborative',
            description: 'Multiple people can edit one project.',
            advantages: ['Shared work'],
            disadvantages: ['More complex permissions'],
          },
          {
            id: 'collab-no',
            label: 'Single-user',
            description: 'Only the owner edits a project.',
            advantages: ['Simpler security model'],
            disadvantages: ['No shared editing'],
          },
        ],
        recommendedOptionId: 'collab-no',
        relatedRequirementIds: [],
      },
    ],
    assumptions: [
      {
        id: 'assumption-open',
        statement: 'Users have a modern browser.',
        rationale: 'The app relies on browser storage APIs.',
        provenance: 'user',
        status: 'unconfirmed',
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
      {
        id: 'assumption-accepted',
        statement: 'Users can export their own backups.',
        provenance: 'ai_proposed',
        status: 'accepted',
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
      {
        id: 'assumption-rejected',
        statement: 'Users always have internet access.',
        provenance: 'ai_proposed',
        status: 'rejected',
        relatedRequirementIds: [],
        createdAt: timestamp,
      },
    ],
    references: [
      {
        id: 'reference-url',
        kind: 'url',
        label: 'Browser storage guidance',
        url: 'https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API',
      },
      {
        id: 'reference-file',
        kind: 'file',
        label: 'Interview notes',
        fileName: 'interview-notes.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
      },
      {
        id: 'reference-note',
        kind: 'note',
        label: 'Research note',
        note: 'Users preferred a small initial release.',
      },
    ],
    exportHistory: [],
    consistencyFindings: [],
  });
}

describe('compilePromptMarkdown', () => {
  it('is deterministic for the same project snapshot', () => {
    const project = makeProject();

    expect(compilePromptMarkdown(project)).toBe(compilePromptMarkdown(project));
    expect(compilePromptMarkdown(project)).toContain('**Project revision:** 8');
    expect(compilePromptMarkdown(project)).not.toContain('generatedAt');
  });

  it('includes accepted requirements and separates proposals and deferred requirements', () => {
    const markdown = compilePromptMarkdown(makeProject());

    expect(markdown).toContain('## Accepted requirements');
    expect(markdown).toContain('Users must be able to create study plans\\.');
    expect(markdown).toContain('Derived from an approved decision');
    expect(markdown).toContain('The first version stores projects locally\\.');
    expect(markdown).toContain('Original wording');
    expect(markdown).toContain('## Requirements requiring review');
    expect(markdown).toContain('Consider recurring plans\\.');
    expect(markdown).toContain('Support importing calendar files\\.');
    expect(markdown).not.toContain('Add a public social feed.');
  });

  it('includes approved decisions but labels pending choices and recommendations as unresolved', () => {
    const markdown = compilePromptMarkdown(makeProject());

    expect(markdown).toContain('## Approved decisions');
    expect(markdown).toContain('Browser storage');
    expect(markdown).toContain('Keep the first release local\\-first\\.');
    expect(markdown).toContain('## Unresolved decisions');
    expect(markdown).toContain('Should users be able to collaborate?');
    expect(markdown).toContain('Suggested option \\(not approved\\)');
    expect(markdown).not.toContain('Approved selection: Single-user');
  });

  it('preserves answered, unresolved, deferred, and intentionally skipped questions with labels', () => {
    const markdown = compilePromptMarkdown(makeProject());

    expect(markdown).toContain('## Clarification responses');
    expect(markdown).toContain('Web app');
    expect(markdown).toContain('Start with desktop web\\.');
    expect(markdown).toContain('## Unresolved questions');
    expect(markdown).toContain('Question · open');
    expect(markdown).toContain('Question · deferred');
    expect(markdown).toContain('## Skipped questions');
    expect(markdown).toContain('Skipped by user');
  });

  it('keeps all assumptions separately labelled as assumptions, never as requirements', () => {
    const markdown = compilePromptMarkdown(makeProject());

    expect(markdown).toContain('## Assumptions (not requirements)');
    expect(markdown).toContain('unconfirmed assumption');
    expect(markdown).toContain('accepted assumption');
    expect(markdown).toContain('rejected assumption');
    const acceptedBlock = markdown.split('## Accepted requirements')[1]?.split('\n## ')[0] ?? '';
    expect(acceptedBlock).not.toContain('Users can export their own backups');
  });

  it('includes only applicable custom sections in deterministic order', () => {
    const markdown = compilePromptMarkdown(makeProject());

    expect(markdown.indexOf('### Objective')).toBeLessThan(
      markdown.indexOf('### Scope and boundaries'),
    );
    expect(markdown).toContain('Keep the first release small\\.');
    expect(markdown).not.toContain('Legacy integrations');
    expect(markdown).not.toContain('This must not be exported.');
    expect(markdown).not.toContain('### Empty section');
    expect(markdown).toContain('Browser storage guidance');
    expect(markdown).toContain('interview\\-notes\\.pdf');
    expect(markdown).toContain('Research note');
  });

  it('escapes Markdown syntax in user-authored text and uses a safe fence for the original request', () => {
    const project = parseProjectBrief({
      ...makeProject(),
      originalRequest: 'Request\n```\n# Still plain text\n```',
      requirements: [
        {
          id: 'requirement-special',
          text: '*bold* [link](javascript:alert(1)) | <script>alert(1)</script>\n- not a real list',
          provenance: 'user',
          status: 'accepted',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    const markdown = compilePromptMarkdown(project);

    expect(markdown).toContain('````text');
    expect(markdown.replace(/\r\n?/g, '\n')).toContain('Request\n```\n# Still plain text\n```');
    expect(markdown).not.toContain('*bold* [link](javascript:alert(1))');
    expect(markdown).toContain(
      '\\*bold\\* \\[link\\]\\(javascript:alert\\(1\\)\\) \\| \\<script\\>alert\\(1\\)\\</script\\>',
    );
    expect(markdown).toContain('\\- not a real list');
  });

  it('omits empty optional sections and rejects invalid project input', () => {
    const markdown = compilePromptMarkdown({
      ...makeProject(),
      summary: undefined,
      sections: [],
      requirements: [],
      decisions: [],
      questions: [],
      assumptions: [],
      references: [],
    });

    expect(markdown).not.toContain('## Summary');
    expect(markdown).not.toContain('## Project brief');
    expect(markdown).not.toContain('## Accepted requirements');
    expect(() => compilePromptMarkdown({ id: 'not-a-project' })).toThrow();
  });

  it('exports unresolved and resolved consistency findings with their user review state', () => {
    const project = parseProjectBrief({
      ...makeProject(),
      requirements: [
        {
          id: 'requirement-local',
          text: 'Data stays on this device.',
          provenance: 'user',
          status: 'accepted',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        {
          id: 'requirement-sync',
          text: 'Data synchronizes to cloud storage.',
          provenance: 'user',
          status: 'accepted',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
      consistencyFindings: [
        {
          id: 'finding-deferred',
          fingerprint: '0123456789abcdef',
          category: 'requirement_conflict',
          severity: 'high',
          title: 'Offline-only data conflicts with cloud synchronization',
          explanation: 'The two accepted requirements cannot both hold.',
          suggestedResolution: 'Clarify whether synchronization is permitted.',
          entityRefs: [
            { kind: 'requirement', id: 'requirement-local' },
            { kind: 'requirement', id: 'requirement-sync' },
          ],
          status: 'deferred',
          reviewNote: 'Revisit after the offline prototype.',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        {
          id: 'finding-resolved',
          fingerprint: 'fedcba9876543210',
          category: 'requirement_conflict',
          severity: 'medium',
          title: 'Resolved scope mismatch',
          explanation: 'Two requirements previously described different user scopes.',
          suggestedResolution: 'Select one scope.',
          entityRefs: [
            { kind: 'requirement', id: 'requirement-local' },
            { kind: 'requirement', id: 'requirement-sync' },
          ],
          status: 'resolved',
          reviewNote: 'The cloud requirement was revised to make synchronization optional.',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    const markdown = compilePromptMarkdown(project);
    expect(markdown).toContain('## Consistency findings requiring review');
    expect(markdown).toContain('deferred · high severity');
    expect(markdown).toContain('Revisit after the offline prototype\\.');
    expect(markdown).toContain('## Resolved consistency findings');
    expect(markdown).toContain(
      'The cloud requirement was revised to make synchronization optional\\.',
    );
  });
});
