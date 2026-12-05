import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  addAiConsistencyFindings,
  addUserRequirement,
} from '../../domain/project/project.commands';
import { createProject } from '../../domain/project/project.lifecycle';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { ConsistencyReviewPanel } from './ConsistencyReviewPanel';

const timestamp = '2026-01-01T10:00:00.000Z';

function makeProject(): ProjectBrief {
  let project = createProject(
    {
      id: 'consistency-panel-test',
      originalRequest: 'Keep study data local.',
      workflowMode: 'deep_planning',
    },
    { actor: 'user', now: timestamp },
  );
  project = addUserRequirement(
    project,
    { id: 'req-local', text: 'Study data must remain on this device.' },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );
  project = addUserRequirement(
    project,
    { id: 'req-cloud', text: 'Study data must synchronize to cloud storage.' },
    { actor: 'user', now: '2026-01-01T10:02:00.000Z' },
  );
  return addAiConsistencyFindings(
    project,
    {
      findings: [
        {
          id: 'finding-storage',
          fingerprint: '0123456789abcdef',
          category: 'requirement_conflict',
          severity: 'high',
          title: 'Local-only storage conflicts with cloud synchronization',
          explanation:
            'One requirement prohibits sending data to the cloud while another requires it.',
          suggestedResolution: 'Decide whether synchronization is allowed or explicitly optional.',
          entityRefs: [
            { kind: 'requirement', id: 'req-local' },
            { kind: 'requirement', id: 'req-cloud' },
          ],
        },
      ],
    },
    { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
  );
}

describe('ConsistencyReviewPanel', () => {
  it('links each finding to its affected project items and requires a note to resolve it', async () => {
    const project = makeProject();
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ConsistencyReviewPanel project={project} isSaving={false} onSave={onSave} />);
    expect(
      screen.getByRole('link', { name: /Study data must remain on this device/ }),
    ).toHaveAttribute('href', '#requirement-req-local');
    expect(screen.getByRole('button', { name: /Record resolution for/ })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Resolution note or reason for deferral/), {
      target: { value: 'The cloud requirement has been revised to make sync optional.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Record resolution for/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.consistencyFindings[0]).toEqual(
      expect.objectContaining({
        status: 'resolved',
        reviewNote: 'The cloud requirement has been revised to make sync optional.',
      }),
    );
    expect(project.consistencyFindings[0]?.status).toBe('open');
  });

  it('allows a user to defer a finding without treating it as resolved', async () => {
    const project = makeProject();
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ConsistencyReviewPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: /Defer finding/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.consistencyFindings[0]).toEqual(
      expect.objectContaining({ status: 'deferred' }),
    );
    expect(savedProjects[0]?.consistencyFindings[0]).not.toHaveProperty('reviewNote');
  });

  it('does not display the new status when repository persistence fails', async () => {
    const project = makeProject();
    const onSave = vi.fn(async () => false);

    render(<ConsistencyReviewPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: /Defer finding/ }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/not saved/i));
    expect(project.consistencyFindings[0]?.status).toBe('open');
  });

  it('allows a deferred finding to be resolved later with a resolution note', async () => {
    const base = makeProject();
    const project: ProjectBrief = {
      ...base,
      consistencyFindings: base.consistencyFindings.map((finding) => ({
        ...finding,
        status: 'deferred',
        reviewNote: 'Revisit after the offline prototype.',
      })),
    };
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ConsistencyReviewPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Resolution note'), {
      target: { value: 'The cloud requirement was changed to optional synchronization.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Record resolution for/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.consistencyFindings[0]).toEqual(
      expect.objectContaining({
        status: 'resolved',
        reviewNote: 'The cloud requirement was changed to optional synchronization.',
      }),
    );
  });
});
