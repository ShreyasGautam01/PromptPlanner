import { describe, expect, it } from 'vitest';
import {
  acceptRequirement,
  addUserRequirement,
  editRequirementText,
  proposeRequirement,
} from './project.commands';
import { createProject } from './project.lifecycle';

const timestamp = '2026-12-06T12:00:00.000Z';

function makeProject() {
  return createProject(
    {
      id: 'wording-review-project',
      originalRequest: 'Build a local-first study planner with weekly plans.',
      workflowMode: 'deep_planning',
    },
    { actor: 'user', now: timestamp },
  );
}

describe('AI-proposed wording approval', () => {
  it('returns an accepted AI proposal to proposed when its wording is edited', () => {
    const proposed = proposeRequirement(
      makeProject(),
      {
        id: 'ai-requirement',
        text: 'The planner can create weekly study schedules.',
      },
      { actor: 'ai', now: '2026-12-06T12:01:00.000Z' },
    );
    const accepted = acceptRequirement(proposed, 'ai-requirement', {
      actor: 'user',
      now: '2026-12-06T12:02:00.000Z',
    });

    const edited = editRequirementText(
      accepted,
      'ai-requirement',
      'The planner lets users create, revise, and review weekly study schedules.',
      { actor: 'user', now: '2026-12-06T12:03:00.000Z' },
    );

    expect(edited.requirements[0]).toEqual(
      expect.objectContaining({
        text: 'The planner lets users create, revise, and review weekly study schedules.',
        originalText: 'The planner can create weekly study schedules.',
        status: 'proposed',
        provenance: 'ai_proposed',
      }),
    );
    expect(accepted.requirements[0]?.status).toBe('accepted');
    expect(edited.originalRequest).toBe(
      'Build a local-first study planner with weekly plans.',
    );
  });

  it('keeps a directly user-provided accepted requirement accepted when edited', () => {
    const project = addUserRequirement(
      makeProject(),
      { id: 'user-requirement', text: 'The app works offline.' },
      { actor: 'user', now: '2026-12-06T12:01:00.000Z' },
    );

    const edited = editRequirementText(
      project,
      'user-requirement',
      'The app works offline after the first load.',
      { actor: 'user', now: '2026-12-06T12:02:00.000Z' },
    );

    expect(edited.requirements[0]?.status).toBe('accepted');
    expect(edited.requirements[0]?.provenance).toBe('user');
  });
});
