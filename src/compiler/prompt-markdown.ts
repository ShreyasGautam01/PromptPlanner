import {
  parseProjectBrief,
  type ProjectBrief,
  type ProjectDecision,
  type ProjectRequirement,
  type ProjectSection,
} from '../domain/project/project.schema';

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

const requirementProvenanceLabels: Record<ProjectRequirement['provenance'], string> = {
  user: 'User-provided',
  ai_proposed: 'AI-proposed',
  derived_from_decision: 'Derived from an approved decision',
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
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
}

function escapeMarkdownText(value: string): string {
  return Array.from(value, (character) =>
    markdownPunctuation.has(character) ? '\\' + character : character,
  ).join('');
}

function formatPlainText(value: string): string {
  return value.replace(/\r\n?/g, '\n').split('\n').map(escapeMarkdownText).join('  \n');
}

function formatHeadingText(value: string): string {
  return escapeMarkdownText(value.replace(/\r\n?/g, ' ').replace(/\s+/g, ' ').trim());
}

function formatTextFence(value: string): string {
  const backtick = String.fromCharCode(96);
  let currentRun = 0;
  let longestRun = 0;

  for (const character of value) {
    if (character === backtick) {
      currentRun += 1;
      longestRun = Math.max(longestRun, currentRun);
    } else {
      currentRun = 0;
    }
  }

  const fence = backtick.repeat(Math.max(3, longestRun + 1));

  return fence + 'text\n' + value + '\n' + fence;
}

function hasText(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function formatBullet(
  label: string,
  value: string,
  details: Array<{ label: string; value: string }> = [],
): string {
  const lines = formatPlainText(value).split('\n');
  const output = ['- **' + formatHeadingText(label) + '** — ' + (lines.shift() ?? '')];

  output.push(...lines.map((line) => '  ' + line));

  for (const detail of details) {
    if (!hasText(detail.value)) {
      continue;
    }

    const detailLines = formatPlainText(detail.value).split('\n');
    output.push('  - **' + formatHeadingText(detail.label) + ':** ' + (detailLines.shift() ?? ''));
    output.push(...detailLines.map((line) => '    ' + line));
  }

  return output.join('\n');
}

function renderAcceptedRequirement(requirement: ProjectRequirement): string {
  const details: Array<{ label: string; value: string }> = [];

  if (hasText(requirement.originalText) && requirement.originalText !== requirement.text) {
    details.push({ label: 'Original wording', value: requirement.originalText });
  }

  if (hasText(requirement.rationale)) {
    details.push({ label: 'Rationale', value: requirement.rationale });
  }

  return formatBullet(
    requirementProvenanceLabels[requirement.provenance],
    requirement.text,
    details,
  );
}

function renderDecision(decision: ProjectDecision): string {
  const selectedOption = decision.options.find((option) => option.id === decision.selectedOptionId);
  const selection = selectedOption?.label ?? decision.customSelection ?? '';
  const details: Array<{ label: string; value: string }> = [];

  details.push({ label: 'Context', value: decision.context });

  if (hasText(selection)) {
    details.push({ label: 'Approved selection', value: selection });
  }

  if (selectedOption?.description) {
    details.push({ label: 'Selection details', value: selectedOption.description });
  }

  if (hasText(decision.rationale)) {
    details.push({ label: 'Rationale', value: decision.rationale });
  }

  return formatBullet('Decided', decision.question, details);
}

function renderUnresolvedDecision(decision: ProjectDecision): string {
  const details: Array<{ label: string; value: string }> = [
    { label: 'Status', value: decision.status },
    { label: 'Context', value: decision.context },
  ];

  if (decision.recommendedOptionId) {
    const recommended = decision.options.find(
      (option) => option.id === decision.recommendedOptionId,
    );

    if (recommended) {
      details.push({
        label: 'Suggested option (not approved)',
        value: recommended.label,
      });
    }
  }

  for (const option of decision.options) {
    const tradeoffs = [
      ...option.advantages.map((item) => 'Advantage: ' + item),
      ...option.disadvantages.map((item) => 'Trade-off: ' + item),
      ...(option.costImplications ? ['Cost: ' + option.costImplications] : []),
      ...(option.complexity ? ['Complexity: ' + option.complexity] : []),
    ];

    details.push({
      label: 'Option — ' + option.label,
      value: [option.description, ...tradeoffs].filter(hasText).join('\n'),
    });
  }

  return formatBullet('Decision requiring review', decision.question, details);
}

function renderQuestionResponse(question: ProjectBrief['questions'][number]): string {
  const selectedLabels = (question.response?.selectedOptionIds ?? [])
    .map((optionId) => question.options.find((option) => option.id === optionId)?.label)
    .filter((label): label is string => Boolean(label));

  const responseParts = [
    ...selectedLabels,
    ...(question.response?.text ? [question.response.text] : []),
  ];

  return formatBullet('Answered', question.prompt, [
    { label: 'Response', value: responseParts.join('\n') },
    { label: 'Why it matters', value: question.whyItMatters },
  ]);
}

function renderSection(section: ProjectSection): string {
  const parts: string[] = [
    '### ' + formatHeadingText(section.title),
    '**Status:** ' + formatHeadingText(section.status.replace(/_/g, ' ')),
  ];

  if (hasText(section.description)) {
    parts.push(formatPlainText(section.description));
  }

  if (hasText(section.content)) {
    parts.push(formatPlainText(section.content));
  }

  return parts.join('\n\n');
}

function renderReference(reference: ProjectBrief['references'][number]): string {
  switch (reference.kind) {
    case 'url':
      return formatBullet(reference.label, reference.url, [
        ...(reference.description ? [{ label: 'Description', value: reference.description }] : []),
        { label: 'Type', value: 'URL reference' },
      ]);
    case 'file':
      return formatBullet(reference.label, reference.fileName, [
        { label: 'Type', value: 'File reference' },
        ...(reference.mimeType ? [{ label: 'MIME type', value: reference.mimeType }] : []),
        ...(reference.sizeBytes !== undefined
          ? [{ label: 'Size in bytes', value: String(reference.sizeBytes) }]
          : []),
        ...(reference.description ? [{ label: 'Description', value: reference.description }] : []),
      ]);
    case 'note':
      return formatBullet(reference.label, reference.note, [
        { label: 'Type', value: 'User note' },
        ...(reference.description ? [{ label: 'Description', value: reference.description }] : []),
      ]);
  }
}

/**
 * Compile a validated ProjectBrief snapshot into deterministic PROMPT.md text.
 *
 * This pure compiler has no clock, random IDs, provider calls, persistence,
 * or React dependencies. Identical snapshots produce identical document text.
 */
export function compilePromptMarkdown(projectInput: unknown): string {
  const project = parseProjectBrief(projectInput);

  const document: string[] = [
    '# ' + formatHeadingText(project.title),
    [
      '**Workflow:** ' + workflowLabels[project.workflowMode],
      '**Task category:** ' + categoryLabels[project.taskCategory],
      '**Project revision:** ' + project.revision,
    ].join('  \n'),
    '## Original request',
    formatTextFence(project.originalRequest),
  ];

  if (hasText(project.summary)) {
    document.push('## Summary', formatPlainText(project.summary));
  }

  const applicableSections = [...project.sections]
    .filter(
      (section) =>
        section.status !== 'not_applicable' &&
        (hasText(section.content) || hasText(section.description)),
    )
    .sort(
      (left, right) =>
        left.order - right.order ||
        compareStable(left.key, right.key) ||
        compareStable(left.id, right.id),
    );

  if (applicableSections.length > 0) {
    document.push('## Project brief', applicableSections.map(renderSection).join('\n\n'));
  }

  const acceptedRequirements = project.requirements.filter(
    (requirement) => requirement.status === 'accepted',
  );
  if (acceptedRequirements.length > 0) {
    document.push(
      '## Accepted requirements',
      acceptedRequirements.map(renderAcceptedRequirement).join('\n'),
    );
  }

  const requirementsForReview = project.requirements.filter(
    (requirement) => requirement.status === 'proposed' || requirement.status === 'deferred',
  );
  if (requirementsForReview.length > 0) {
    document.push(
      '## Requirements requiring review',
      requirementsForReview
        .map((requirement) =>
          formatBullet(
            requirement.status + ' · ' + requirementProvenanceLabels[requirement.provenance],
            requirement.text,
            requirement.rationale ? [{ label: 'Rationale', value: requirement.rationale }] : [],
          ),
        )
        .join('\n'),
    );
  }

  const decidedDecisions = project.decisions.filter((decision) => decision.status === 'decided');
  if (decidedDecisions.length > 0) {
    document.push('## Approved decisions', decidedDecisions.map(renderDecision).join('\n'));
  }

  const unresolvedDecisions = project.decisions.filter(
    (decision) => decision.status === 'pending' || decision.status === 'deferred',
  );
  if (unresolvedDecisions.length > 0) {
    document.push(
      '## Unresolved decisions',
      unresolvedDecisions.map(renderUnresolvedDecision).join('\n'),
    );
  }

  const answeredQuestions = project.questions.filter((question) => question.status === 'answered');
  if (answeredQuestions.length > 0) {
    document.push(
      '## Clarification responses',
      answeredQuestions.map(renderQuestionResponse).join('\n'),
    );
  }

  const unresolvedQuestions = project.questions.filter(
    (question) => question.status === 'open' || question.status === 'deferred',
  );
  if (unresolvedQuestions.length > 0) {
    document.push(
      '## Unresolved questions',
      unresolvedQuestions
        .map((question) =>
          formatBullet('Question · ' + question.status, question.prompt, [
            { label: 'Why it matters', value: question.whyItMatters },
          ]),
        )
        .join('\n'),
    );
  }

  const skippedQuestions = project.questions.filter((question) => question.status === 'skipped');
  if (skippedQuestions.length > 0) {
    document.push(
      '## Skipped questions',
      skippedQuestions
        .map((question) =>
          formatBullet('Skipped by user', question.prompt, [
            { label: 'Why it matters', value: question.whyItMatters },
          ]),
        )
        .join('\n'),
    );
  }

  if (project.assumptions.length > 0) {
    document.push(
      '## Assumptions (not requirements)',
      project.assumptions
        .map((assumption) =>
          formatBullet(
            assumption.status +
              ' assumption · ' +
              requirementProvenanceLabels[assumption.provenance],
            assumption.statement,
            assumption.rationale ? [{ label: 'Rationale', value: assumption.rationale }] : [],
          ),
        )
        .join('\n'),
    );
  }

  const consistencyFindingsForReview = project.consistencyFindings.filter(
    (finding) => finding.status === 'open' || finding.status === 'deferred',
  );
  if (consistencyFindingsForReview.length > 0) {
    document.push(
      '## Consistency findings requiring review',
      consistencyFindingsForReview
        .map((finding) => {
          const linkedItems = finding.entityRefs.map((reference) => {
            if (reference.kind === 'requirement') {
              const item = project.requirements.find(
                (requirement) => requirement.id === reference.id,
              );
              return item ? 'Requirement: ' + item.text : 'Requirement: ' + reference.id;
            }
            const item = project.decisions.find((decision) => decision.id === reference.id);
            return item ? 'Decision: ' + item.question : 'Decision: ' + reference.id;
          });
          return formatBullet(
            finding.status + ' · ' + finding.severity + ' severity',
            finding.title,
            [
              { label: 'Explanation', value: finding.explanation },
              { label: 'Suggested resolution (not applied)', value: finding.suggestedResolution },
              ...(finding.reviewNote
                ? [{ label: 'Deferral note', value: finding.reviewNote }]
                : []),
              { label: 'Linked items', value: linkedItems.join('\n') },
            ],
          );
        })
        .join('\n'),
    );
  }

  const resolvedConsistencyFindings = project.consistencyFindings.filter(
    (finding) => finding.status === 'resolved',
  );
  if (resolvedConsistencyFindings.length > 0) {
    document.push(
      '## Resolved consistency findings',
      resolvedConsistencyFindings
        .map((finding) =>
          formatBullet('Resolved by user', finding.title, [
            { label: 'Resolution note', value: finding.reviewNote ?? '' },
            { label: 'Original explanation', value: finding.explanation },
          ]),
        )
        .join('\n'),
    );
  }

  if (project.references.length > 0) {
    document.push('## References', project.references.map(renderReference).join('\n'));
  }

  return document.join('\n\n').trimEnd() + '\n';
}
