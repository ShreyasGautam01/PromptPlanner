import { describe, expect, it } from 'vitest';
import { addUserRequirement, proposeRequirement } from '../domain/project/project.commands';
import { createProject } from '../domain/project/project.lifecycle';
import { parseProjectBrief, type ProjectBrief } from '../domain/project/project.schema';
import {
  compileAgentInstructionExports,
  validateAgentSkillFile,
} from './agent-instruction-exports';

const timestamp = '2026-12-14T10:00:00.000Z';

function makeProject(): ProjectBrief {
  let project = createProject(
    {
      id: 'agent-export-project',
      title: 'Local Study Planner',
      originalRequest: 'Build a local-first study planner.\nKeep personal data on this device.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );

  project = parseProjectBrief({
    ...project,
    summary: 'Unapproved model summary must not become implementation scope.',
    sections: [
      {
        id: 'section-repository-guidance',
        key: 'repository-guidance',
        title: 'Repository guidance',
        description: 'Project-specific coding constraints.',
        content: 'Run focused tests before the full test suite.',
        status: 'complete',
        agentExportTarget: 'repository_instructions',
        order: 0,
      },
      {
        id: 'section-review-workflow',
        key: 'review-workflow',
        title: 'Review workflow',
        description:
          'Review a pull request and identify correctness risks. Use when asked to review code changes.',
        content: '1. Read the diff.\n2. Trace changed behavior.\n3. Report actionable findings.',
        status: 'complete',
        agentExportTarget: 'agent_skill',
        order: 1,
      },
      {
        id: 'section-unfinished-skill',
        key: 'unfinished-skill',
        title: 'Unfinished workflow',
        description: 'An incomplete workflow. Use when asked for this procedure.',
        content: 'This is not complete yet.',
        status: 'in_progress',
        agentExportTarget: 'agent_skill',
        order: 2,
      },
      {
        id: 'section-ordinary',
        key: 'ordinary',
        title: 'Ordinary context',
        content: 'Do not include this section in agent-facing files.',
        status: 'complete',
        agentExportTarget: 'none',
        order: 3,
      },
    ],
  });

  project = addUserRequirement(
    project,
    {
      id: 'requirement-local-data',
      text: 'All study data must remain on this device.',
      rationale: 'The first release must work without a backend.',
      sectionId: 'section-repository-guidance',
    },
    { actor: 'user', now: '2026-12-14T10:01:00.000Z' },
  );

  return proposeRequirement(
    project,
    {
      id: 'requirement-calendar-import',
      text: 'Consider importing calendar files.',
    },
    { actor: 'ai', now: '2026-12-14T10:02:00.000Z' },
  );
}

describe('compileAgentInstructionExports', () => {
  it('keeps AGENTS.md, Agent Skills, and task prompts distinct and purpose-specific', () => {
    const project = makeProject();
    const result = compileAgentInstructionExports(project);

    expect(Object.keys(result.files)).toEqual([
      'AGENTS.md',
      'skills/review-workflow/SKILL.md',
      'tasks/AC-001-all-study-data-must-remain-on-this-device.md',
    ]);

    expect(result.files['AGENTS.md']).toContain('# Repository-specific agent instructions');
    expect(result.files['AGENTS.md']).toContain('Run focused tests before the full test suite.');
    expect(result.files['AGENTS.md']).not.toContain('Review a pull request');

    const skill = result.files['skills/review-workflow/SKILL.md'] ?? '';
    expect(skill).toContain('name: review-workflow');
    expect(skill).toContain('description: "Review a pull request');
    expect(skill).toContain('# Review workflow');
    expect(skill).toContain('1. Read the diff.');

    const taskPrompt =
      result.files['tasks/AC-001-all-study-data-must-remain-on-this-device.md'] ?? '';
    expect(taskPrompt).toContain('# Implementation task prompt: AC-001');
    expect(taskPrompt).toContain('All study data must remain on this device\\.');
    expect(taskPrompt).toContain('Draft and not yet verified');
    expect(taskPrompt).toContain('Build a local-first study planner.');
    expect(taskPrompt).not.toContain(
      'Unapproved model summary must not become implementation scope.',
    );
    expect(taskPrompt).not.toContain('Consider importing calendar files.');
    expect(result.issues).toEqual([
      '"Unfinished workflow" was not exported as an Agent Skill because it must be complete and contain workflow instructions.',
    ]);
  });

  it('includes answered clarifications and decisions linked directly from an accepted requirement', () => {
    const base = makeProject();
    const requirementId = 'requirement-local-data';
    const project = parseProjectBrief({
      ...base,
      requirements: base.requirements.map((requirement) =>
        requirement.id === requirementId
          ? {
              ...requirement,
              questionId: 'question-storage-location',
              decisionId: 'decision-browser-storage',
            }
          : requirement,
      ),
      questions: [
        {
          id: 'question-storage-location',
          prompt: 'Where must study data be stored?',
          whyItMatters: 'The storage location determines the privacy boundary.',
          responseType: 'single_choice',
          status: 'answered',
          priority: { impact: 5, uncertainty: 4, dependency: 3 },
          options: [
            {
              id: 'option-device-only',
              label: 'On this device only',
              description: 'Do not send study data to a remote service.',
              tradeoffs: [],
            },
            {
              id: 'option-cloud',
              label: 'Cloud synchronized',
              description: 'Allow remote storage and synchronization.',
              tradeoffs: [],
            },
          ],
          response: {
            selectedOptionIds: ['option-device-only'],
            answeredAt: timestamp,
          },
          relatedRequirementIds: [],
          createdAt: timestamp,
        },
      ],
      decisions: [
        {
          id: 'decision-browser-storage',
          question: 'Which browser persistence mechanism should be used?',
          context: 'The first release must work locally without a backend.',
          status: 'decided',
          options: [
            {
              id: 'option-indexeddb',
              label: 'IndexedDB',
              description: 'Structured browser storage suitable for larger records.',
              advantages: ['Supports structured records'],
              disadvantages: ['Requires asynchronous access'],
            },
            {
              id: 'option-localstorage',
              label: 'localStorage',
              description: 'Simple synchronous key-value browser storage.',
              advantages: ['Simple API'],
              disadvantages: ['String-only values and smaller practical capacity'],
            },
          ],
          selectedOptionId: 'option-indexeddb',
          decidedAt: timestamp,
          relatedRequirementIds: [],
        },
      ],
    });

    const result = compileAgentInstructionExports(project);
    const taskPath = Object.keys(result.files).find((path) => path.startsWith('tasks/'));
    const taskPrompt = taskPath ? result.files[taskPath] : '';

    expect(taskPrompt).toContain('## Directly linked clarifications');
    expect(taskPrompt).toContain('On this device only');
    expect(taskPrompt).toContain('Do not send study data to a remote service\\.');
    expect(taskPrompt).toContain('## Directly linked decisions');
    expect(taskPrompt).toContain('IndexedDB');
    expect(taskPrompt).toContain('Structured browser storage suitable for larger records\\.');
  });

  it('uses identical acceptance IDs and task prompt IDs for the accepted-requirement order', () => {
    const project = makeProject();
    const result = compileAgentInstructionExports(project);
    const taskPaths = Object.keys(result.files).filter((path) => path.startsWith('tasks/'));

    expect(taskPaths).toHaveLength(1);
    expect(taskPaths[0]).toContain('AC-001-');
    expect(result.files[taskPaths[0] ?? '']).toContain('AC-001');
    expect(result.files[taskPaths[0] ?? '']).not.toContain('AC-002');
  });

  it('omits AGENTS.md and skill directories when no section explicitly opts in', () => {
    const project = createProject(
      {
        id: 'agent-export-none',
        title: 'Ordinary project',
        originalRequest: 'Write a short note.',
        workflowMode: 'quick_refinement',
        taskCategory: 'software',
      },
      { actor: 'user', now: timestamp },
    );
    const result = compileAgentInstructionExports(project);

    expect(result.files).toEqual({});
    expect(result.issues).toEqual([]);
  });

  it('omits a selected skill when its description is missing or violates the standard length', () => {
    const base = createProject(
      {
        id: 'agent-export-invalid-description',
        title: 'Invalid skill description',
        originalRequest: 'Create a repeatable workflow.',
        workflowMode: 'deep_planning',
        taskCategory: 'software',
      },
      { actor: 'user', now: timestamp },
    );
    const project = parseProjectBrief({
      ...base,
      sections: [
        {
          id: 'section-too-long',
          key: 'long-description',
          title: 'Long description',
          description: 'A'.repeat(1025),
          content: 'Perform the workflow carefully.',
          status: 'complete',
          agentExportTarget: 'agent_skill',
          order: 0,
        },
      ],
    });
    const result = compileAgentInstructionExports(project);

    expect(result.files).toEqual({});
    expect(result.issues[0]).toContain('description must not exceed 1,024 characters');
  });

  it('is deterministic for the same ProjectBrief snapshot', () => {
    const project = makeProject();

    expect(compileAgentInstructionExports(structuredClone(project))).toEqual(
      compileAgentInstructionExports(project),
    );
  });
});

describe('validateAgentSkillFile', () => {
  const validSkill = [
    '---',
    'name: review-workflow',
    'description: "Review a pull request. Use when asked to review code."',
    '---',
    '',
    '# Review workflow',
    '',
    'Read the diff and report findings.',
    '',
  ].join('\n');

  it('accepts valid required frontmatter with a name matching its directory', () => {
    expect(() =>
      validateAgentSkillFile('skills/review-workflow/SKILL.md', validSkill),
    ).not.toThrow();
  });

  it.each([
    ['missing frontmatter', 'skills/review-workflow/SKILL.md', '# Skill\nInstructions'],
    [
      'missing description',
      'skills/review-workflow/SKILL.md',
      '---\nname: review-workflow\n---\n\n# Skill\nInstructions',
    ],
    [
      'empty body',
      'skills/review-workflow/SKILL.md',
      '---\nname: review-workflow\ndescription: "Useful skill"\n---\n',
    ],
    [
      'invalid characters',
      'skills/review--workflow/SKILL.md',
      '---\nname: review--workflow\ndescription: "Useful skill"\n---\n\n# Skill\nInstructions',
    ],
    ['name mismatch', 'skills/other-name/SKILL.md', validSkill],
    [
      'description too long',
      'skills/review-workflow/SKILL.md',
      '---\nname: review-workflow\ndescription: "' +
        'A'.repeat(1025) +
        '"\n---\n\n# Skill\nInstructions',
    ],
  ])('rejects %s', (_label, path, content) => {
    expect(() => validateAgentSkillFile(path, content)).toThrow();
  });
});
