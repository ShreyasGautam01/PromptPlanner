import { describe, expect, it } from 'vitest';
import {
  acceptRequirement,
  addUserRequirement,
  answerQuestion,
  deferQuestion,
  deferRequirement,
  addProjectSection,
  updateProjectSection,
  DomainCommandError,
  editRequirementText,
  proposeRequirement,
  rejectRequirement,
  skipQuestion,
} from './project.commands';
import {
  PROJECT_SCHEMA_VERSION,
  parseProjectBrief,
  type ClarificationQuestion,
  type ProjectBrief,
} from './project.schema';

const createdAt = '2026-12-05T12:00:00.000Z';
const commandTime = '2026-12-05T12:01:00.000Z';
const laterTime = '2026-12-05T12:02:00.000Z';

function makeProject(overrides: Partial<ProjectBrief> = {}): ProjectBrief {
  return parseProjectBrief({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: 'project-1',
    title: 'PromptPlanner domain test',
    createdAt,
    updatedAt: createdAt,
    revision: 1,
    workflowMode: 'deep_planning',
    taskCategory: 'software',
    originalRequest: '  Build a small application.\n',
    sections: [],
    requirements: [],
    questions: [],
    decisions: [],
    consistencyFindings: [],
    assumptions: [],
    references: [],
    exportHistory: [],
    ...overrides,
  });
}

function makeQuestion(status: ClarificationQuestion['status'] = 'open'): ClarificationQuestion {
  const base: ClarificationQuestion = {
    id: 'question-1',
    prompt: 'Which users should the application support?',
    whyItMatters: 'This affects the permission model.',
    responseType: 'single_choice',
    status,
    priority: { impact: 5, uncertainty: 4, dependency: 3 },
    options: [
      { id: 'single', label: 'One user', tradeoffs: ['Simple access model'] },
      { id: 'multiple', label: 'Multiple users', tradeoffs: ['More access-control work'] },
    ],
    relatedRequirementIds: [],
    createdAt,
  };

  if (status === 'answered') {
    return {
      ...base,
      response: { selectedOptionIds: ['single'], answeredAt: commandTime },
    };
  }

  return base;
}

function makeAiProposal() {
  return proposeRequirement(
    makeProject(),
    {
      id: 'requirement-1',
      text: 'The application should support keyboard navigation.',
      rationale: 'Improves accessibility.',
    },
    { actor: 'ai', now: commandTime },
  );
}

function expectDomainError(callback: () => unknown, code: DomainCommandError['code']): void {
  try {
    callback();
    throw new Error('Expected a DomainCommandError.');
  } catch (error) {
    expect(error).toBeInstanceOf(DomainCommandError);
    expect((error as DomainCommandError).code).toBe(code);
  }
}

describe('section commands', () => {
  it('defaults new sections to no agent export and lets the user explicitly assign a purpose', () => {
    const project = makeProject();
    const added = addProjectSection(
      project,
      { id: 'section-1', key: 'review-workflow', title: 'Review workflow' },
      { actor: 'user', now: commandTime },
    );

    expect(added.sections[0]?.agentExportTarget).toBe('none');

    const updated = updateProjectSection(
      added,
      'section-1',
      {
        title: 'Review workflow',
        description: 'Review code changes. Use when asked to review a pull request.',
        content: 'Read the diff and report actionable findings.',
        status: 'complete',
        agentExportTarget: 'agent_skill',
      },
      { actor: 'user', now: laterTime },
    );

    expect(updated.sections[0]?.agentExportTarget).toBe('agent_skill');
    expect(updated.sections[0]?.description).toContain('Use when asked');
    expect(updated.revision).toBe(3);
    expect(project.sections).toEqual([]);
  });
});

describe('requirement commands', () => {
  it('creates AI-generated requirements as proposed, never accepted', () => {
    const project = makeAiProposal();
    const requirement = project.requirements[0];

    expect(requirement?.provenance).toBe('ai_proposed');
    expect(requirement?.status).toBe('proposed');
    expect(project.revision).toBe(2);
  });

  it('does not mutate the input project when proposing a requirement', () => {
    const original = makeProject();
    const result = proposeRequirement(
      original,
      { id: 'requirement-1', text: 'Add keyboard navigation.' },
      { actor: 'ai', now: commandTime },
    );

    expect(original.requirements).toHaveLength(0);
    expect(original.revision).toBe(1);
    expect(result).not.toBe(original);
  });

  it('rejects proposal creation from a user or system actor', () => {
    expectDomainError(
      () =>
        proposeRequirement(
          makeProject(),
          { id: 'requirement-1', text: 'AI-suggested requirement.' },
          { actor: 'user', now: commandTime },
        ),
      'actor_not_allowed',
    );
  });

  it('adds a user-stated requirement as accepted user provenance', () => {
    const project = addUserRequirement(
      makeProject(),
      { id: 'requirement-user', text: 'The interface must support dark mode.' },
      { actor: 'user', now: commandTime },
    );

    expect(project.requirements[0]).toMatchObject({
      id: 'requirement-user',
      provenance: 'user',
      status: 'accepted',
    });
  });

  it('requires an explicit user actor to accept an AI proposal', () => {
    expectDomainError(
      () => acceptRequirement(makeAiProposal(), 'requirement-1', { actor: 'ai', now: laterTime }),
      'actor_not_allowed',
    );
    expectDomainError(
      () =>
        acceptRequirement(makeAiProposal(), 'requirement-1', {
          actor: 'system',
          now: laterTime,
        }),
      'actor_not_allowed',
    );
  });

  it('accepts a proposal through the user command and increments revision once', () => {
    const proposed = makeAiProposal();
    const accepted = acceptRequirement(proposed, 'requirement-1', {
      actor: 'user',
      now: laterTime,
    });

    expect(accepted.requirements[0]?.status).toBe('accepted');
    expect(accepted.requirements[0]?.provenance).toBe('ai_proposed');
    expect(accepted.revision).toBe(proposed.revision + 1);
    expect(accepted.updatedAt).toBe(laterTime);
  });

  it('rejects a proposal through an explicit user command', () => {
    const rejected = rejectRequirement(makeAiProposal(), 'requirement-1', {
      actor: 'user',
      now: laterTime,
    });

    expect(rejected.requirements[0]?.status).toBe('rejected');
  });

  it('defers a proposal and allows a later explicit acceptance', () => {
    const deferred = deferRequirement(makeAiProposal(), 'requirement-1', {
      actor: 'user',
      now: laterTime,
    });
    const accepted = acceptRequirement(deferred, 'requirement-1', {
      actor: 'user',
      now: '2026-12-05T12:03:00.000Z',
    });

    expect(deferred.requirements[0]?.status).toBe('deferred');
    expect(accepted.requirements[0]?.status).toBe('accepted');
  });

  it('does not allow a rejected requirement to be accepted again implicitly', () => {
    const rejected = rejectRequirement(makeAiProposal(), 'requirement-1', {
      actor: 'user',
      now: laterTime,
    });

    expectDomainError(
      () =>
        acceptRequirement(rejected, 'requirement-1', {
          actor: 'user',
          now: '2026-12-05T12:03:00.000Z',
        }),
      'invalid_transition',
    );
  });

  it('allows a user to retract an accepted requirement by rejecting it', () => {
    const accepted = acceptRequirement(makeAiProposal(), 'requirement-1', {
      actor: 'user',
      now: laterTime,
    });
    const rejected = rejectRequirement(accepted, 'requirement-1', {
      actor: 'user',
      now: '2026-12-05T12:03:00.000Z',
    });

    expect(rejected.requirements[0]?.status).toBe('rejected');
  });

  it('keeps the requirement ID stable when editing text and captures original wording once', () => {
    const proposed = makeAiProposal();
    const edited = editRequirementText(
      proposed,
      'requirement-1',
      'The application must support keyboard navigation.',
      { actor: 'user', now: laterTime },
    );
    const editedAgain = editRequirementText(
      edited,
      'requirement-1',
      'Keyboard navigation must work throughout the application.',
      { actor: 'user', now: '2026-12-05T12:03:00.000Z' },
    );

    expect(editedAgain.requirements[0]).toMatchObject({
      id: 'requirement-1',
      text: 'Keyboard navigation must work throughout the application.',
      originalText: 'The application should support keyboard navigation.',
      status: 'proposed',
    });
  });

  it('does not change revision for a no-op text edit', () => {
    const proposed = makeAiProposal();
    const result = editRequirementText(proposed, 'requirement-1', proposed.requirements[0]!.text, {
      actor: 'user',
      now: laterTime,
    });

    expect(result.revision).toBe(proposed.revision);
  });

  it('does not allow AI or system actors to edit requirement text', () => {
    const proposed = makeAiProposal();

    expectDomainError(
      () =>
        editRequirementText(proposed, 'requirement-1', 'Changed by AI.', {
          actor: 'ai',
          now: laterTime,
        }),
      'actor_not_allowed',
    );
  });

  it('preserves originalRequest across every requirement command', () => {
    const initial = makeProject();
    const userAdded = addUserRequirement(
      initial,
      { id: 'user-1', text: 'The app needs offline support.' },
      { actor: 'user', now: commandTime },
    );
    const proposed = proposeRequirement(
      userAdded,
      { id: 'ai-1', text: 'The app should support keyboard navigation.' },
      { actor: 'ai', now: laterTime },
    );
    const accepted = acceptRequirement(proposed, 'ai-1', {
      actor: 'user',
      now: '2026-12-05T12:03:00.000Z',
    });

    expect(accepted.originalRequest).toBe(initial.originalRequest);
  });

  it('rejects an invalid requirement timestamp that moves project time backwards', () => {
    expectDomainError(
      () =>
        acceptRequirement(makeAiProposal(), 'requirement-1', {
          actor: 'user',
          now: '2026-12-05T11:59:00.000Z',
        }),
      'invalid_timestamp',
    );
  });

  it('rejects unknown requirement IDs', () => {
    expectDomainError(
      () =>
        acceptRequirement(makeProject(), 'missing', {
          actor: 'user',
          now: commandTime,
        }),
      'entity_not_found',
    );
  });

  it('rejects duplicate requirement IDs through full-project validation', () => {
    const project = addUserRequirement(
      makeProject(),
      { id: 'same-id', text: 'First requirement.' },
      { actor: 'user', now: commandTime },
    );

    expect(() =>
      addUserRequirement(
        project,
        { id: 'same-id', text: 'Duplicate ID requirement.' },
        { actor: 'user', now: laterTime },
      ),
    ).toThrow();
  });
});

describe('question commands', () => {
  it('answers a single-choice question with the selected option', () => {
    const project = makeProject({ questions: [makeQuestion()] });
    const answered = answerQuestion(
      project,
      'question-1',
      { selectedOptionIds: ['multiple'] },
      { actor: 'user', now: commandTime },
    );

    expect(answered.questions[0]?.status).toBe('answered');
    expect(answered.questions[0]?.response).toEqual({
      selectedOptionIds: ['multiple'],
      answeredAt: commandTime,
    });
  });

  it('answers a free-text question with a text response', () => {
    const question: ClarificationQuestion = {
      ...makeQuestion(),
      responseType: 'free_text',
      options: [],
    };
    const project = makeProject({ questions: [question] });
    const answered = answerQuestion(
      project,
      'question-1',
      { text: 'Only individual users for the first release.' },
      { actor: 'user', now: commandTime },
    );

    expect(answered.questions[0]?.response?.text).toBe(
      'Only individual users for the first release.',
    );
  });

  it('rejects invalid responses through schema validation', () => {
    const project = makeProject({ questions: [makeQuestion()] });

    expect(() =>
      answerQuestion(
        project,
        'question-1',
        { selectedOptionIds: ['not-an-option'] },
        { actor: 'user', now: commandTime },
      ),
    ).toThrow();
  });

  it('allows a user to revise an existing answer', () => {
    const project = makeProject({ questions: [makeQuestion('answered')] });
    const revised = answerQuestion(
      project,
      'question-1',
      { selectedOptionIds: ['multiple'], text: 'This is a growing team.' },
      { actor: 'user', now: laterTime },
    );

    expect(revised.questions[0]?.response).toEqual({
      selectedOptionIds: ['multiple'],
      text: 'This is a growing team.',
      answeredAt: laterTime,
    });
  });

  it('allows answering a deferred question', () => {
    const project = makeProject({ questions: [makeQuestion('deferred')] });
    const answered = answerQuestion(
      project,
      'question-1',
      { selectedOptionIds: ['single'] },
      { actor: 'user', now: commandTime },
    );

    expect(answered.questions[0]?.status).toBe('answered');
  });

  it('does not allow AI to answer questions', () => {
    const project = makeProject({ questions: [makeQuestion()] });

    expectDomainError(
      () =>
        answerQuestion(
          project,
          'question-1',
          { selectedOptionIds: ['single'] },
          { actor: 'ai', now: commandTime },
        ),
      'actor_not_allowed',
    );
  });

  it('skips an open question without retaining a response', () => {
    const project = makeProject({ questions: [makeQuestion()] });
    const skipped = skipQuestion(project, 'question-1', {
      actor: 'user',
      now: commandTime,
    });

    expect(skipped.questions[0]?.status).toBe('skipped');
    expect(skipped.questions[0]?.response).toBeUndefined();
  });

  it('defers an open question and keeps it answerable later', () => {
    const project = makeProject({ questions: [makeQuestion()] });
    const deferred = deferQuestion(project, 'question-1', {
      actor: 'user',
      now: commandTime,
    });
    const answered = answerQuestion(
      deferred,
      'question-1',
      { selectedOptionIds: ['single'] },
      { actor: 'user', now: laterTime },
    );

    expect(deferred.questions[0]?.status).toBe('deferred');
    expect(answered.questions[0]?.status).toBe('answered');
  });

  it('allows a deferred question to be skipped', () => {
    const project = makeProject({ questions: [makeQuestion('deferred')] });
    const skipped = skipQuestion(project, 'question-1', {
      actor: 'user',
      now: commandTime,
    });

    expect(skipped.questions[0]?.status).toBe('skipped');
  });

  it('does not allow answered questions to be skipped or deferred', () => {
    const project = makeProject({ questions: [makeQuestion('answered')] });

    expectDomainError(
      () => skipQuestion(project, 'question-1', { actor: 'user', now: laterTime }),
      'invalid_transition',
    );
    expectDomainError(
      () => deferQuestion(project, 'question-1', { actor: 'user', now: laterTime }),
      'invalid_transition',
    );
  });

  it('does not allow skipped questions to be answered again', () => {
    const project = makeProject({ questions: [makeQuestion('skipped')] });

    expectDomainError(
      () =>
        answerQuestion(
          project,
          'question-1',
          { selectedOptionIds: ['single'] },
          { actor: 'user', now: laterTime },
        ),
      'invalid_transition',
    );
  });

  it('increments project revision for a successful question command', () => {
    const project = makeProject({ questions: [makeQuestion()] });
    const deferred = deferQuestion(project, 'question-1', {
      actor: 'user',
      now: commandTime,
    });

    expect(deferred.revision).toBe(project.revision + 1);
    expect(project.questions[0]?.status).toBe('open');
  });

  it('rejects question commands for an unknown question ID', () => {
    expectDomainError(
      () => skipQuestion(makeProject(), 'missing', { actor: 'user', now: commandTime }),
      'entity_not_found',
    );
  });
});
