import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createProject, renameProject } from '../../domain/project/project.lifecycle';
import {
  createProjectRevisionHistoryEntry,
  type ProjectExportHistoryEntry,
} from '../../domain/project/project-history';
import { ProjectHistoryPanel } from './ProjectHistoryPanel';

const timestamp = '2026-12-15T12:00:00.000Z';

function makeProject() {
  return createProject(
    {
      id: 'history-panel-project',
      title: 'History panel test',
      originalRequest: 'Build a private project workspace and inspect its revisions.',
      workflowMode: 'deep_planning',
    },
    { actor: 'user', now: timestamp },
  );
}

describe('ProjectHistoryPanel', () => {
  it('compares two saved revisions without replacing the current project', () => {
    const project = makeProject();
    const renamed = renameProject(project, 'Updated history panel test', {
      actor: 'user',
      now: '2026-12-15T12:10:00.000Z',
    });
    const entries = [
      createProjectRevisionHistoryEntry(null, project),
      createProjectRevisionHistoryEntry(project, renamed),
    ];

    render(
      <ProjectHistoryPanel
        entries={entries}
        isLoading={false}
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Compare revisions' })).toBeInTheDocument();
    expect(screen.getByLabelText('Earlier revision')).toHaveValue('1');
    expect(screen.getByLabelText('Later revision')).toHaveValue('2');
    expect(screen.getByText('Revision 1 → Revision 2')).toBeInTheDocument();
    expect(screen.getByText('Project details')).toBeInTheDocument();
    expect(screen.getByText('1 project field changed')).toBeInTheDocument();
    expect(screen.getByText('Earlier: History panel test')).toBeInTheDocument();
    expect(screen.getByText('Later: Updated history panel test')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Create a separate project from revision 1' }),
    ).toBeInTheDocument();
  });

  it('passes the selected snapshot to the separate-copy action', async () => {
    const revision = createProjectRevisionHistoryEntry(null, makeProject());
    const onRestoreAsCopy = vi.fn(async () => undefined);

    render(
      <ProjectHistoryPanel
        entries={[revision]}
        isLoading={false}
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={onRestoreAsCopy}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Create a separate project from revision 1' }),
    );

    expect(onRestoreAsCopy).toHaveBeenCalledWith(revision);
  });

  it('explains when the selected later revision is not newer', () => {
    const project = makeProject();
    const renamed = renameProject(project, 'Updated history panel test', {
      actor: 'user',
      now: '2026-12-15T12:10:00.000Z',
    });
    const entries = [
      createProjectRevisionHistoryEntry(null, project),
      createProjectRevisionHistoryEntry(project, renamed),
    ];

    render(
      <ProjectHistoryPanel
        entries={entries}
        isLoading={false}
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText('Earlier revision'), { target: { value: '2' } });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The later snapshot must have a higher revision number',
    );
  });

  it('shows saved revisions and lets the user inspect a read-only snapshot', () => {
    const project = makeProject();
    const revision = createProjectRevisionHistoryEntry(null, project);

    render(
      <ProjectHistoryPanel
        entries={[revision]}
        isLoading={false}
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Revision history' })).toBeInTheDocument();
    expect(screen.getByText('Initial project snapshot')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inspect snapshot' }));

    const preview = screen.getByRole('region', { name: 'Revision 1 snapshot' });
    expect(preview).toHaveTextContent('History panel test');
    expect(preview).toHaveTextContent(
      'Build a private project workspace and inspect its revisions.',
    );
    expect(preview).toHaveTextContent(/read-only snapshot/i);
  });

  it('lists generated outputs with the source revision and filename', () => {
    const project = makeProject();
    const revision = createProjectRevisionHistoryEntry(null, project);
    const output: ProjectExportHistoryEntry = {
      id: 'export-history-panel-1',
      projectId: project.id,
      kind: 'export',
      format: 'prompt_markdown',
      generatedAt: '2026-12-15T12:05:00.000Z',
      projectRevision: 1,
      fileName: 'history-panel-test.md',
    };

    render(
      <ProjectHistoryPanel
        entries={[revision, output]}
        isLoading={false}
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    expect(screen.getByText('PROMPT.md')).toBeInTheDocument();
    expect(screen.getByText('Generated from project revision 1.')).toBeInTheDocument();
    expect(screen.getByText('history-panel-test.md')).toBeInTheDocument();
  });

  it('shows a recoverable history loading error', () => {
    render(
      <ProjectHistoryPanel
        entries={[]}
        isLoading={false}
        isSaving={false}
        error="Local history could not be loaded."
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Local history could not be loaded.');
    expect(screen.getByRole('button', { name: 'Retry history' })).toBeInTheDocument();
  });

  it('shows a loading state without presenting an empty history message', () => {
    render(
      <ProjectHistoryPanel
        entries={[]}
        isLoading
        isSaving={false}
        error={null}
        onRetry={() => undefined}
        onRestoreAsCopy={async () => undefined}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading project history');
    expect(screen.queryByText('No saved project revisions are available.')).not.toBeInTheDocument();
  });
});
