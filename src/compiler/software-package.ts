import { parseProjectBrief, type ProjectBrief } from '../domain/project/project.schema';
import { compilePromptMarkdown } from './prompt-markdown';

export interface SoftwareSpecificationFiles {
  'PROMPT.md': string;
  'SPECIFICATION.md': string;
  'DECISIONS.md': string;
  'ACCEPTANCE.md': string;
  'TASKS.md': string;
  'brief.json': string;
}

export interface SoftwareSpecificationPackage {
  projectId: string;
  projectRevision: number;
  files: SoftwareSpecificationFiles;
}

const provenanceLabels: Record<ProjectBrief['requirements'][number]['provenance'], string> = {
  user: 'User-provided',
  ai_proposed: 'AI-proposed',
  derived_from_decision: 'Derived from an approved decision',
};
const workflowLabels: Record<ProjectBrief['workflowMode'], string> = {
  quick_refinement: 'Quick refinement',
  deep_planning: 'Deep planning',
};
const categoryLabels: Record<ProjectBrief['taskCategory'], string> = {
  general: 'General',
  software: 'Software',
  research: 'Research',
  writing: 'Writing',
  data_analysis: 'Data analysis',
  debugging: 'Debugging',
  learning: 'Learning',
  business: 'Business',
};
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

function compareStable(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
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
function projectHeader(project: ProjectBrief): string {
  return [
    '> Source project revision: ' + project.revision,
    '> Project schema version: ' + project.schemaVersion,
    '> Workflow: ' + workflowLabels[project.workflowMode],
    '> Task category: ' + categoryLabels[project.taskCategory],
  ].join('\n');
}
function renderItem(
  identifier: string,
  label: string,
  value: string,
  details: Array<{ label: string; value: string }> = [],
): string {
  const valueLines = textBlock(value).split('\n');
  const output = [
    '- **' + identifier + ' · ' + headingText(label) + '** — ' + (valueLines.shift() ?? ''),
  ];
  output.push(...valueLines.map((line) => '  ' + line));
  for (const detail of details) {
    if (!detail.value.trim()) continue;
    const detailLines = textBlock(detail.value).split('\n');
    output.push('  - **' + headingText(detail.label) + ':** ' + (detailLines.shift() ?? ''));
    output.push(...detailLines.map((line) => '    ' + line));
  }
  return output.join('\n');
}
function applicableSections(project: ProjectBrief) {
  return project.sections
    .filter((section) => section.status !== 'not_applicable')
    .filter((section) => Boolean(section.description?.trim() || section.content?.trim()))
    .sort(
      (left, right) =>
        left.order - right.order ||
        compareStable(left.key, right.key) ||
        compareStable(left.id, right.id),
    );
}

function compileSpecification(project: ProjectBrief): string {
  const lines = [
    '# Software specification: ' + headingText(project.title),
    projectHeader(project),
    '## Product intent',
    project.summary ? textBlock(project.summary) : 'No separate project summary has been recorded.',
    '## Original request',
    safeFence(project.originalRequest),
  ];
  const sections = applicableSections(project);
  if (sections.length > 0) {
    lines.push(
      '## Project context and design',
      ...sections.map((section) =>
        [
          '### ' + headingText(section.title),
          '**Status:** ' + headingText(section.status.replace(/_/g, ' ')),
          ...(section.description ? [textBlock(section.description)] : []),
          ...(section.content ? [textBlock(section.content)] : []),
        ].join('\n\n'),
      ),
    );
  }

  const accepted = project.requirements.filter((item) => item.status === 'accepted');
  lines.push(
    '## Accepted requirements',
    accepted.length > 0
      ? accepted
          .map((item) =>
            renderItem(item.id, provenanceLabels[item.provenance], item.text, [
              ...(item.originalText && item.originalText !== item.text
                ? [{ label: 'Original wording', value: item.originalText }]
                : []),
              ...(item.rationale ? [{ label: 'Rationale', value: item.rationale }] : []),
              ...(item.decisionId ? [{ label: 'Decision source', value: item.decisionId }] : []),
            ]),
          )
          .join('\n')
      : 'No requirements have been accepted in this project snapshot.',
  );

  const review = project.requirements.filter(
    (item) => item.status === 'proposed' || item.status === 'deferred',
  );
  if (review.length > 0) {
    lines.push(
      '## Requirements requiring review',
      review
        .map((item) =>
          renderItem(item.id, item.status + ' · ' + provenanceLabels[item.provenance], item.text, [
            ...(item.rationale ? [{ label: 'Rationale', value: item.rationale }] : []),
          ]),
        )
        .join('\n'),
    );
  }
  const rejected = project.requirements.filter((item) => item.status === 'rejected');
  if (rejected.length > 0) {
    lines.push(
      '## Rejected requirements (excluded from scope)',
      rejected
        .map((item) =>
          renderItem(item.id, 'Rejected · ' + provenanceLabels[item.provenance], item.text),
        )
        .join('\n'),
    );
  }

  const decided = project.decisions.filter((item) => item.status === 'decided');
  if (decided.length > 0) {
    lines.push(
      '## Approved design decisions',
      decided
        .map((decision) => {
          const selected = decision.options.find(
            (option) => option.id === decision.selectedOptionId,
          );
          return renderItem(decision.id, 'Decided', decision.question, [
            { label: 'Context', value: decision.context },
            {
              label: 'Approved selection',
              value: selected?.label ?? decision.customSelection ?? '',
            },
            ...(decision.rationale ? [{ label: 'Rationale', value: decision.rationale }] : []),
          ]);
        })
        .join('\n'),
    );
  }

  if (project.assumptions.length > 0) {
    lines.push(
      '## Assumptions (not requirements)',
      project.assumptions
        .map((item) =>
          renderItem(
            item.id,
            item.status + ' · ' + provenanceLabels[item.provenance],
            item.statement,
            [...(item.rationale ? [{ label: 'Rationale', value: item.rationale }] : [])],
          ),
        )
        .join('\n'),
    );
  }

  const unresolved: string[] = [];
  for (const decision of project.decisions) {
    if (decision.status === 'pending' || decision.status === 'deferred') {
      unresolved.push(renderItem(decision.id, 'Decision · ' + decision.status, decision.question));
    }
  }
  for (const question of project.questions) {
    if (question.status === 'open' || question.status === 'deferred') {
      unresolved.push(
        renderItem(question.id, 'Question · ' + question.status, question.prompt, [
          { label: 'Why it matters', value: question.whyItMatters },
        ]),
      );
    }
  }
  for (const finding of project.consistencyFindings) {
    if (finding.status === 'open' || finding.status === 'deferred') {
      unresolved.push(
        renderItem(finding.id, 'Consistency finding · ' + finding.status, finding.title, [
          { label: 'Explanation', value: finding.explanation },
          { label: 'Suggested resolution (not applied)', value: finding.suggestedResolution },
        ]),
      );
    }
  }
  if (unresolved.length > 0) lines.push('## Unresolved items', unresolved.join('\n'));

  if (project.references.length > 0) {
    lines.push(
      '## References',
      project.references
        .map((reference) => {
          if (reference.kind === 'url')
            return renderItem(reference.id, reference.label, reference.url);
          if (reference.kind === 'file')
            return renderItem(reference.id, reference.label, reference.fileName);
          return renderItem(reference.id, reference.label, reference.note);
        })
        .join('\n'),
    );
  }
  lines.push(
    '## Specification boundaries',
    'This document reflects accepted project data in the source snapshot. Proposed or deferred requirements, unresolved decisions, questions, and assumptions are not approvals. Implementation details that are not recorded in the project have not been inferred.',
  );
  return lines.join('\n\n').trimEnd() + '\n';
}

function compileDecisions(project: ProjectBrief): string {
  const lines = ['# Decisions: ' + headingText(project.title), projectHeader(project)];
  const decided = project.decisions.filter((item) => item.status === 'decided');
  const unresolved = project.decisions.filter(
    (item) => item.status === 'pending' || item.status === 'deferred',
  );
  if (decided.length > 0) {
    lines.push(
      '## Approved decisions',
      decided
        .map((decision) => {
          const selected = decision.options.find(
            (option) => option.id === decision.selectedOptionId,
          );
          return renderItem(decision.id, 'Decided', decision.question, [
            { label: 'Context', value: decision.context },
            { label: 'Selected option', value: selected?.label ?? decision.customSelection ?? '' },
            ...(selected?.description
              ? [{ label: 'Selection details', value: selected.description }]
              : []),
            ...(decision.rationale ? [{ label: 'Rationale', value: decision.rationale }] : []),
            ...(decision.relatedRequirementIds.length > 0
              ? [
                  {
                    label: 'Related requirements',
                    value: decision.relatedRequirementIds.join(', '),
                  },
                ]
              : []),
          ]);
        })
        .join('\n'),
    );
  }
  if (unresolved.length > 0) {
    lines.push(
      '## Decisions requiring user input',
      unresolved
        .map((decision) => {
          const details = [
            { label: 'Status', value: decision.status },
            { label: 'Context', value: decision.context },
            ...(decision.recommendedOptionId
              ? [
                  {
                    label: 'Recommendation (not approved)',
                    value:
                      decision.options.find((option) => option.id === decision.recommendedOptionId)
                        ?.label ?? '',
                  },
                ]
              : []),
            ...decision.options.map((option) => ({
              label: 'Option · ' + option.label,
              value:
                option.description +
                (option.advantages.length > 0
                  ? '\nAdvantages: ' + option.advantages.join('; ')
                  : '') +
                (option.disadvantages.length > 0
                  ? '\nTrade-offs: ' + option.disadvantages.join('; ')
                  : '') +
                (option.costImplications ? '\nCost: ' + option.costImplications : '') +
                (option.complexity ? '\nComplexity: ' + option.complexity : ''),
            })),
          ];
          return renderItem(decision.id, 'Unresolved decision', decision.question, details);
        })
        .join('\n'),
    );
  }
  const derived = project.requirements.filter(
    (item) => item.provenance === 'derived_from_decision',
  );
  if (derived.length > 0) {
    lines.push(
      '## Requirements derived from decisions',
      derived
        .map((item) =>
          renderItem(item.id, item.status + ' · Decision ' + item.decisionId, item.text),
        )
        .join('\n'),
    );
  }
  if (project.decisions.length === 0) {
    lines.push(
      '## Recorded decisions',
      'No decisions have been recorded in this project snapshot.',
    );
  }
  lines.push(
    '## Decision policy',
    'Only decisions with status decided are approved. Recommendations and pending/deferred choices are not approvals.',
  );
  return lines.join('\n\n').trimEnd() + '\n';
}

function compileAcceptance(project: ProjectBrief): string {
  const lines = [
    '# Acceptance criteria: ' + headingText(project.title),
    projectHeader(project),
    'The checks below are draft acceptance candidates derived verbatim from accepted requirements. They are not test results. The project model has no dedicated verification-method field, so a concrete test procedure must be supplied before claiming a check is fully testable.',
  ];
  const accepted = project.requirements.filter((item) => item.status === 'accepted');
  if (accepted.length > 0) {
    lines.push(
      '## Draft acceptance checks',
      accepted
        .map((item, index) =>
          renderItem(
            'AC-' + String(index + 1).padStart(3, '0'),
            'Not yet verified · Source ' + item.id,
            item.text,
            [{ label: 'Verification method', value: 'Not specified in the project snapshot.' }],
          ),
        )
        .join('\n'),
    );
  } else {
    lines.push(
      '## Draft acceptance checks',
      'No accepted requirements are available to derive acceptance checks. Approve or add requirements first.',
    );
  }
  const decisions = project.decisions.filter(
    (item) => item.status === 'pending' || item.status === 'deferred',
  );
  const questions = project.questions.filter(
    (item) => item.status === 'open' || item.status === 'deferred',
  );
  if (decisions.length + questions.length > 0) {
    lines.push(
      '## Outstanding scope questions',
      [
        ...decisions.map((item) => renderItem(item.id, 'Decision · ' + item.status, item.question)),
        ...questions.map((item) => renderItem(item.id, 'Question · ' + item.status, item.prompt)),
      ].join('\n'),
    );
  }
  lines.push(
    '## Verification status',
    'No acceptance check is marked complete by this compiler. Verification evidence, test environment, and pass/fail results are not stored in the current ProjectBrief model.',
  );
  return lines.join('\n\n').trimEnd() + '\n';
}

function compileTasks(project: ProjectBrief): string {
  const lines = [
    '# Implementation tasks: ' + headingText(project.title),
    projectHeader(project),
    'This is a first-pass traceability backlog, not a sprint plan. Tasks are derived only from accepted requirements and unresolved user decisions. Owners, estimates, implementation dependencies, and execution status are not inferred.',
  ];
  const accepted = project.requirements.filter((item) => item.status === 'accepted');
  if (accepted.length > 0) {
    lines.push(
      '## Requirement implementation',
      accepted
        .map((item, index) =>
          renderItem(
            'TASK-' + String(index + 1).padStart(3, '0'),
            'Not started · Source ' + item.id,
            'Implement and verify: ' + item.text,
            [{ label: 'Acceptance reference', value: 'AC-' + String(index + 1).padStart(3, '0') }],
          ),
        )
        .join('\n'),
    );
  } else {
    lines.push(
      '## Requirement implementation',
      'No implementation tasks can be derived because this project snapshot contains no accepted requirements.',
    );
  }
  const planning: string[] = [];
  for (const decision of project.decisions) {
    if (decision.status === 'pending' || decision.status === 'deferred') {
      planning.push(
        renderItem(decision.id, 'Resolve decision · ' + decision.status, decision.question),
      );
    }
  }
  for (const question of project.questions) {
    if (question.status === 'open' || question.status === 'deferred') {
      planning.push(
        renderItem(question.id, 'Address clarification · ' + question.status, question.prompt),
      );
    }
  }
  for (const requirement of project.requirements) {
    if (requirement.status === 'proposed' || requirement.status === 'deferred') {
      planning.push(
        renderItem(requirement.id, 'Review requirement · ' + requirement.status, requirement.text),
      );
    }
  }
  for (const finding of project.consistencyFindings) {
    if (finding.status === 'open' || finding.status === 'deferred') {
      planning.push(
        renderItem(finding.id, 'Review consistency · ' + finding.status, finding.title),
      );
    }
  }
  if (planning.length > 0) {
    lines.push('## Planning follow-up (not implementation approval)', planning.join('\n'));
  }
  return lines.join('\n\n').trimEnd() + '\n';
}

/** Compile all package files from one validated source snapshot. */
export function compileSoftwareSpecificationPackage(
  projectInput: unknown,
): SoftwareSpecificationPackage {
  const project = parseProjectBrief(projectInput);
  const files: SoftwareSpecificationFiles = {
    'PROMPT.md': compilePromptMarkdown(project),
    'SPECIFICATION.md': compileSpecification(project),
    'DECISIONS.md': compileDecisions(project),
    'ACCEPTANCE.md': compileAcceptance(project),
    'TASKS.md': compileTasks(project),
    'brief.json': JSON.stringify(project, null, 2) + '\n',
  };
  return { projectId: project.id, projectRevision: project.revision, files };
}

const utf8 = new TextEncoder();
function writeUint16(target: Uint8Array, offset: number, value: number): void {
  new DataView(target.buffer).setUint16(offset, value, true);
}
function writeUint32(target: Uint8Array, offset: number, value: number): void {
  new DataView(target.buffer).setUint32(offset, value, true);
}
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) === 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function concatenate(chunks: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

/** Create a dependency-free ZIP archive using the ZIP store method. */
export function createSoftwareSpecificationZip(
  packageFiles: SoftwareSpecificationFiles,
): Uint8Array {
  const localEntries: Uint8Array[] = [];
  const centralEntries: Uint8Array[] = [];
  let localOffset = 0;
  let entryCount = 0;

  for (const [fileName, content] of Object.entries(packageFiles)) {
    const nameBytes = utf8.encode(fileName);
    const contentBytes = utf8.encode(content);
    const checksum = crc32(contentBytes);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    writeUint32(localHeader, 0, 0x04034b50);
    writeUint16(localHeader, 4, 20);
    writeUint16(localHeader, 6, 0x0800);
    writeUint16(localHeader, 8, 0);
    writeUint16(localHeader, 10, 0);
    writeUint16(localHeader, 12, 0x0021);
    writeUint32(localHeader, 14, checksum);
    writeUint32(localHeader, 18, contentBytes.length);
    writeUint32(localHeader, 22, contentBytes.length);
    writeUint16(localHeader, 26, nameBytes.length);
    writeUint16(localHeader, 28, 0);
    localHeader.set(nameBytes, 30);
    localEntries.push(localHeader, contentBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    writeUint32(centralHeader, 0, 0x02014b50);
    writeUint16(centralHeader, 4, 20);
    writeUint16(centralHeader, 6, 20);
    writeUint16(centralHeader, 8, 0x0800);
    writeUint16(centralHeader, 10, 0);
    writeUint16(centralHeader, 12, 0);
    writeUint16(centralHeader, 14, 0x0021);
    writeUint32(centralHeader, 16, checksum);
    writeUint32(centralHeader, 20, contentBytes.length);
    writeUint32(centralHeader, 24, contentBytes.length);
    writeUint16(centralHeader, 28, nameBytes.length);
    writeUint16(centralHeader, 30, 0);
    writeUint16(centralHeader, 32, 0);
    writeUint16(centralHeader, 34, 0);
    writeUint16(centralHeader, 36, 0);
    writeUint32(centralHeader, 38, 0);
    writeUint32(centralHeader, 42, localOffset);
    centralHeader.set(nameBytes, 46);
    centralEntries.push(centralHeader);

    localOffset += localHeader.length + contentBytes.length;
    entryCount += 1;
  }

  const centralDirectory = concatenate(centralEntries);
  const endRecord = new Uint8Array(22);
  writeUint32(endRecord, 0, 0x06054b50);
  writeUint16(endRecord, 4, 0);
  writeUint16(endRecord, 6, 0);
  writeUint16(endRecord, 8, entryCount);
  writeUint16(endRecord, 10, entryCount);
  writeUint32(endRecord, 12, centralDirectory.length);
  writeUint32(endRecord, 16, localOffset);
  writeUint16(endRecord, 20, 0);

  return concatenate([...localEntries, centralDirectory, endRecord]);
}
