import {
  parseProjectBrief,
  type ProjectBrief,
  type ProjectRequirement,
  type ProjectSection,
} from '../domain/project/project.schema';

export interface AgentInstructionExportPackage {
  /** Extra paths to merge into the software specification ZIP. */
  files: Record<string, string>;
  /** Designated sections that could not safely be exported. */
  issues: string[];
}

const markdownPunctuation = new Set([
  '\\',
  String.fromCharCode(96),
  '*',
  '_',
  '{',
  '}',
  '[',
  ']',
  '(',
  ')',
  '#',
  '+',
  '-',
  '.',
  '!',
  '|',
  '>',
  '~',
  '<',
]);

function escapeMarkdown(value: string): string {
  return Array.from(value, (character) =>
    markdownPunctuation.has(character) ? '\\' + character : character,
  ).join('');
}

function textBlock(value: string): string {
  return value.replace(/\r\n?/g, '\n').split('\n').map(escapeMarkdown).join('  \n');
}

function headingText(value: string): string {
  return escapeMarkdown(value.replace(/\r\n?/g, ' ').replace(/\s+/g, ' ').trim());
}

function safeFence(value: string): string {
  const backtick = String.fromCharCode(96);
  let currentRun = 0;
  let longestRun = 0;
  for (const character of value) {
    currentRun = character === backtick ? currentRun + 1 : 0;
    longestRun = Math.max(longestRun, currentRun);
  }
  const fence = backtick.repeat(Math.max(3, longestRun + 1));
  return fence + 'text\n' + value + '\n' + fence;
}

function slug(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-+/g, '-')
      .slice(0, 48)
      .replace(/-+$/g, '') || 'requirement'
  );
}

function acceptanceId(index: number): string {
  return 'AC-' + String(index + 1).padStart(3, '0');
}

function skillNameIsValid(name: string): boolean {
  if (name.length < 1 || name.length > 64 || name.startsWith('-') || name.endsWith('-')) {
    return false;
  }
  if (name.includes('--')) return false;

  return Array.from(name).every(
    (character) =>
      (character >= 'a' && character <= 'z') ||
      (character >= '0' && character <= '9') ||
      character === '-',
  );
}

/**
 * Validate the exact, deliberately small YAML frontmatter subset emitted by
 * this compiler. A JSON-quoted scalar is also valid YAML and protects colons,
 * quotes, and newlines in the user-authored description.
 */
export function validateAgentSkillFile(filePath: string, content: string): void {
  const pathParts = filePath.split('/');
  if (pathParts.length !== 3 || pathParts[0] !== 'skills' || pathParts[2] !== 'SKILL.md') {
    throw new Error('Agent Skill file path must be skills/<name>/SKILL.md.');
  }

  const directoryName = pathParts[1] ?? '';
  const normalizedContent = content.replace(/\r\n/g, '\n');
  const contentLines = normalizedContent.split('\n');
  if (contentLines[0] !== '---') {
    throw new Error('Agent Skill must start with a YAML frontmatter block.');
  }

  const closingIndex = contentLines.indexOf('---', 1);
  if (closingIndex < 0) {
    throw new Error('Agent Skill frontmatter must have a closing delimiter.');
  }

  const frontmatterLines = contentLines.slice(1, closingIndex);
  const body = contentLines.slice(closingIndex + 1).join('\n');
  if (frontmatterLines.length !== 2) {
    throw new Error(
      'Agent Skill frontmatter must contain only the required name and description fields.',
    );
  }

  const nameLine = frontmatterLines[0] ?? '';
  const descriptionLine = frontmatterLines[1] ?? '';
  if (!nameLine.startsWith('name: ') || !descriptionLine.startsWith('description: ')) {
    throw new Error(
      'Agent Skill frontmatter must contain name and description fields in that order.',
    );
  }

  const name = nameLine.slice('name: '.length);
  const encodedDescription = descriptionLine.slice('description: '.length);
  let description: unknown;
  try {
    description = JSON.parse(encodedDescription);
  } catch {
    throw new Error('Agent Skill description is not a valid quoted YAML string.');
  }

  if (!skillNameIsValid(name)) {
    throw new Error('Agent Skill name must be 1–64 lowercase letters, numbers, or single hyphens.');
  }
  if (name !== directoryName) {
    throw new Error('Agent Skill name must match its directory name.');
  }
  if (typeof description !== 'string' || description.trim().length === 0) {
    throw new Error('Agent Skill description must be non-empty text.');
  }
  if (description.length > 1024) {
    throw new Error('Agent Skill description must not exceed 1,024 characters.');
  }
  if (!body.trim()) {
    throw new Error(
      'Agent Skill must contain non-empty workflow instructions after its frontmatter.',
    );
  }
}

function compileRepositoryInstructions(project: ProjectBrief, sections: ProjectSection[]): string {
  const lines = [
    '# Repository-specific agent instructions',
    '> Project: ' + headingText(project.title),
    '> Source project revision: ' + project.revision,
    '',
    'The sections below were explicitly designated as repository-level coding-agent instructions. They are not task prompts or reusable skills.',
  ];

  for (const section of sections) {
    lines.push('', '## ' + headingText(section.title));
    if (section.description) lines.push('', '> ' + textBlock(section.description));
    lines.push('', section.content?.trim() ?? '');
  }

  return lines.join('\n').trimEnd() + '\n';
}

function linkedDecisions(project: ProjectBrief, requirement: ProjectRequirement) {
  return project.decisions.filter(
    (item) =>
      item.relatedRequirementIds.includes(requirement.id) || requirement.decisionId === item.id,
  );
}

function linkedQuestions(project: ProjectBrief, requirement: ProjectRequirement) {
  return project.questions.filter(
    (item) =>
      item.relatedRequirementIds.includes(requirement.id) || requirement.questionId === item.id,
  );
}

function linkedAssumptions(project: ProjectBrief, requirementId: string) {
  return project.assumptions.filter((item) => item.relatedRequirementIds.includes(requirementId));
}

function linkedReferences(project: ProjectBrief, requirement: ProjectRequirement) {
  const ids = new Set(requirement.referenceIds);
  return project.references.filter((item) => ids.has(item.id));
}

function compileTaskPrompt(
  project: ProjectBrief,
  requirement: ProjectRequirement,
  index: number,
): string {
  const acId = acceptanceId(index);
  const lines = [
    '# Implementation task prompt: ' + acId,
    '> Project: ' + headingText(project.title),
    '> Source project revision: ' + project.revision,
    '> Source requirement: ' + headingText(requirement.id),
    '> Requirement provenance: ' + requirement.provenance,
    '',
    '## Role',
    'Act as an implementation agent working in the project repository. Inspect the existing code and architecture before proposing or changing files.',
    '',
    '## Objective',
    textBlock(requirement.text),
    '',
    '## Original user request',
    safeFence(project.originalRequest),
  ];

  if (requirement.rationale) {
    lines.push('', '## Requirement rationale', textBlock(requirement.rationale));
  }

  const relatedSection = project.sections.find((item) => item.id === requirement.sectionId);
  if (relatedSection && relatedSection.status === 'complete') {
    lines.push(
      '',
      '## Directly linked project section',
      '### ' + headingText(relatedSection.title),
      textBlock(relatedSection.content ?? ''),
    );
  }

  const decisions = linkedDecisions(project, requirement);
  if (decisions.length > 0) {
    lines.push('', '## Directly linked decisions');
    for (const decision of decisions) {
      const selected = decision.options.find((option) => option.id === decision.selectedOptionId);
      lines.push(
        '',
        '### ' +
          headingText(decision.id) +
          ' · ' +
          (decision.status === 'decided' ? 'Approved' : 'Unresolved'),
        textBlock(decision.question),
        textBlock('Context: ' + decision.context),
        textBlock(
          decision.status === 'decided'
            ? 'Approved selection: ' +
                (selected?.label ?? decision.customSelection ?? 'Selection not recorded.')
            : 'No selection is approved. Resolve this decision with the user before making a dependent choice.',
        ),
      );
      if (selected?.description)
        lines.push(textBlock('Selected option details: ' + selected.description));
      if (decision.rationale) lines.push(textBlock('Rationale: ' + decision.rationale));
      if (decision.status !== 'decided') {
        lines.push('Available options (not approved):');
        for (const option of decision.options) {
          lines.push('- ' + textBlock(option.label + ' — ' + option.description));
        }
      }
    }
  }

  const questions = linkedQuestions(project, requirement);
  if (questions.length > 0) {
    lines.push('', '## Directly linked clarifications');
    for (const question of questions) {
      lines.push(
        '',
        '### ' + headingText(question.id) + ' · ' + question.status,
        textBlock(question.prompt),
        textBlock('Why it matters: ' + question.whyItMatters),
      );

      if (question.status === 'answered' && question.response) {
        const selectedOptions = (question.response.selectedOptionIds ?? [])
          .map((optionId) => question.options.find((option) => option.id === optionId))
          .filter((option) => option !== undefined);
        if (selectedOptions.length > 0) {
          lines.push(
            textBlock(
              'User-selected options: ' +
                selectedOptions
                  .map(
                  (option) =>
                    option.label +
                    (option.description ? ' — ' + option.description : ''),
                )
                  .join('; '),
            ),
          );
        }
        if (question.response.text) {
          lines.push(textBlock('User response: ' + question.response.text));
        }
      } else if (question.status === 'skipped') {
        lines.push('The user intentionally skipped this clarification. Do not invent an answer.');
      } else {
        lines.push(
          'No answer is approved. Resolve this question with the user only if it blocks implementation.',
        );
      }
    }
  }

  const assumptions = linkedAssumptions(project, requirement.id);
  if (assumptions.length > 0) {
    lines.push('', '## Directly linked assumptions (not requirements)');
    for (const assumption of assumptions) {
      lines.push(
        '',
        '- **' +
          headingText(assumption.id) +
          ' · ' +
          assumption.status +
          '** — ' +
          textBlock(assumption.statement),
      );
    }
  }

  const references = linkedReferences(project, requirement);
  if (references.length > 0) {
    lines.push('', '## Linked references');
    for (const reference of references) {
      if (reference.kind === 'url') {
        lines.push('- ' + headingText(reference.label) + ': ' + textBlock(reference.url));
      } else if (reference.kind === 'file') {
        lines.push('- ' + headingText(reference.label) + ': ' + textBlock(reference.fileName));
      } else {
        lines.push('- ' + headingText(reference.label) + ': ' + textBlock(reference.note));
      }
    }
  }

  lines.push(
    '',
    '## Acceptance check',
    '**' + acId + ' · Draft and not yet verified**',
    textBlock(requirement.text),
    'This statement is traced to the approved requirement. It is not a test procedure or evidence of completion; define a concrete verification method and run it before reporting the task as done.',
    '',
    '## Execution boundaries',
    '- Implement only the approved objective above; do not silently expand scope.',
    '- Preserve existing architecture and user-approved decisions. Ask the user when a linked unresolved decision materially blocks implementation.',
    '- Add or update focused tests for changed behavior.',
    '- Do not run destructive commands, expose secrets, or claim checks passed unless they were actually run.',
    '- Report changed files, verification performed, and remaining limitations.',
  );

  return lines.join('\n').trimEnd() + '\n';
}

/** Compile optional agent exports and per-requirement task prompts from one validated snapshot. */
export function compileAgentInstructionExports(
  projectInput: unknown,
): AgentInstructionExportPackage {
  const project = parseProjectBrief(projectInput);
  const files: Record<string, string> = {};
  const issues: string[] = [];

  const repositorySections = project.sections.filter(
    (section) => section.agentExportTarget === 'repository_instructions',
  );
  const eligibleRepositorySections: ProjectSection[] = [];
  for (const section of repositorySections) {
    if (section.status !== 'complete' || !section.content?.trim()) {
      issues.push(
        '"' +
          section.title +
          '" was not added to AGENTS.md because it must be complete and contain instructions.',
      );
    } else {
      eligibleRepositorySections.push(section);
    }
  }
  if (eligibleRepositorySections.length > 0) {
    files['AGENTS.md'] = compileRepositoryInstructions(project, eligibleRepositorySections);
  }

  const skillSections = project.sections.filter(
    (section) => section.agentExportTarget === 'agent_skill',
  );
  const usedSkillNames = new Set<string>();
  for (const section of skillSections) {
    if (section.status !== 'complete' || !section.content?.trim()) {
      issues.push(
        '"' +
          section.title +
          '" was not exported as an Agent Skill because it must be complete and contain workflow instructions.',
      );
      continue;
    }

    const name = section.key;
    const filePath = 'skills/' + name + '/SKILL.md';
    if (!section.description?.trim()) {
      issues.push(
        '"' +
          section.title +
          '" was not exported as an Agent Skill because its description is missing.',
      );
      continue;
    }
    if (usedSkillNames.has(name)) {
      issues.push(
        '"' +
          section.title +
          '" was not exported because another section already uses the Agent Skill name "' +
          name +
          '".',
      );
      continue;
    }

    const skillFile = [
      '---',
      'name: ' + name,
      'description: ' + JSON.stringify(section.description),
      '---',
      '',
      '# ' + headingText(section.title),
      '',
      section.content.trim(),
      '',
    ].join('\n');

    try {
      validateAgentSkillFile(filePath, skillFile);
      files[filePath] = skillFile;
      usedSkillNames.add(name);
    } catch (error) {
      issues.push(
        '"' +
          section.title +
          '" was not exported as an Agent Skill: ' +
          (error instanceof Error ? error.message : 'frontmatter validation failed.'),
      );
    }
  }

  const accepted = project.requirements.filter((item) => item.status === 'accepted');
  accepted.forEach((requirement, index) => {
    const acId = acceptanceId(index);
    const fileName = 'tasks/' + acId + '-' + slug(requirement.text) + '.md';
    files[fileName] = compileTaskPrompt(project, requirement, index);
  });

  return { files, issues };
}
