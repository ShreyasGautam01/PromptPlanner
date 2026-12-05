import { describe, expect, it } from 'vitest';
import {
  acceptAssumption,
  addProjectSection,
  addUserAssumption,
  DomainCommandError,
  updateProjectSection,
} from './project.commands';
import { createProject } from './project.lifecycle';
import type { DomainCommandContext } from './project.commands';
import type { ProjectBrief } from './project.schema';

const createdAt = '2026-12-05T12:00:00.000Z';
const nextTime = '2026-12-05T12:01:00.000Z';
const laterTime = '2026-12-05T12:02:00.000Z';

function makeProject(): ProjectBrief {
  return createProject(
    {
      id: 'workspace-project',
      originalRequest: 'Build a local-first study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: createdAt },
  );
}

const userContext: DomainCommandContext = { actor: 'user', now: nextTime };

describe('project section commands', () => {
  it('adds a stable section with the next display order', () => {
    const original = makeProject();
    const first = addProjectSection(
      original,
      { id: 'section-one', key: 'objective', title: 'Objective' },
      userContext,
    );
    const second = addProjectSection(
      first,
      { id: 'section-two', key: 'constraints', title: 'Constraints' },
      { actor: 'user', now: laterTime },
    );

    expect(first.sections[0]).toMatchObject({
      id: 'section-one',
      key: 'objective',
      title: 'Objective',
      status: 'not_started',
      order: 0,
      content: '',
    });
    expect(second.sections[1]?.order).toBe(1);
    expect(original.sections).toEqual([]);
    expect(original.revision).toBe(1);
  });

  it('rejects duplicate section keys and non-user actors', () => {
    const withSection = addProjectSection(
      makeProject(),
      { id: 'section-one', key: 'objective', title: 'Objective' },
      userContext,
    );

    expect(() =>
      addProjectSection(
        withSection,
        { id: 'section-two', key: 'objective', title: 'Another objective' },
        { actor: 'user', now: laterTime },
      ),
    ).toThrow(DomainCommandError);

    expect(() =>
      addProjectSection(
        makeProject(),
        { id: 'section-one', key: 'objective', title: 'Objective' },
        { actor: 'ai', now: nextTime },
      ),
    ).toThrow(DomainCommandError);
  });

  it('updates section content and status without mutating the prior revision', () => {
    const original = addProjectSection(
      makeProject(),
      { id: 'section-one', key: 'objective', title: 'Objective' },
      userContext,
    );
    const updated = updateProjectSection(
      original,
      'section-one',
      {
        title: 'Product objective',
        content: 'Help users organize study sessions.',
        status: 'in_progress',
      },
      { actor: 'user', now: laterTime },
    );

    expect(updated.sections[0]).toMatchObject({
      id: 'section-one',
      title: 'Product objective',
      content: 'Help users organize study sessions.',
      status: 'in_progress',
    });
    expect(original.sections[0]?.content).toBe('');
    expect(updated.revision).toBe(original.revision + 1);
  });

  it('rejects updates to a section that does not exist', () => {
    expect(() =>
      updateProjectSection(
        makeProject(),
        'missing-section',
        { title: 'Missing', content: '', status: 'not_started' },
        userContext,
      ),
    ).toThrow(DomainCommandError);
  });
});

describe('assumption commands', () => {
  it('records a user-entered assumption as unconfirmed, not as a requirement', () => {
    const project = addUserAssumption(
      makeProject(),
      {
        id: 'assumption-one',
        statement: 'Users will have internet access during setup.',
        rationale: 'This may affect offline onboarding.',
      },
      userContext,
    );

    expect(project.assumptions[0]).toMatchObject({
      id: 'assumption-one',
      provenance: 'user',
      status: 'unconfirmed',
      relatedRequirementIds: [],
    });
    expect(project.requirements).toEqual([]);
  });

  it('requires a user action to confirm an assumption and preserves provenance', () => {
    const unconfirmed = addUserAssumption(
      makeProject(),
      { id: 'assumption-one', statement: 'A modern browser is available.' },
      userContext,
    );
    const accepted = acceptAssumption(unconfirmed, 'assumption-one', {
      actor: 'user',
      now: laterTime,
    });

    expect(accepted.assumptions[0]).toMatchObject({
      provenance: 'user',
      status: 'accepted',
    });
    expect(unconfirmed.assumptions[0]?.status).toBe('unconfirmed');
    expect(accepted.revision).toBe(unconfirmed.revision + 1);
  });

  it('does not allow a rejected assumption to be accepted again', () => {
    const unconfirmed = addUserAssumption(
      makeProject(),
      { id: 'assumption-one', statement: 'A modern browser is available.' },
      userContext,
    );

    expect(() =>
      acceptAssumption(
        {
          ...unconfirmed,
          assumptions: unconfirmed.assumptions.map((item) => ({
            ...item,
            status: 'rejected' as const,
          })),
        },
        'assumption-one',
        { actor: 'user', now: laterTime },
      ),
    ).toThrow(DomainCommandError);
  });
});
