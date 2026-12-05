import { IDBFactory } from 'fake-indexeddb';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ProjectRepository } from './application/ports/project.repository';
import { ProjectRepositoryError } from './application/ports/project.repository';
import { App } from './App';
import { IndexedDbProjectRepository } from './persistence/indexeddb/project-indexeddb.repository';

let databaseSequence = 0;

function createTestRepository(
  factory = new IDBFactory(),
  databaseName = 'promptplanner-app-test-' + databaseSequence++,
): IndexedDbProjectRepository {
  return new IndexedDbProjectRepository({ factory, databaseName });
}

function renderApp(repository: ProjectRepository = createTestRepository()) {
  return render(<App repository={repository} />);
}

async function waitForProjectList() {
  await screen.findByRole('button', { name: 'Create project' });
}

async function createProject(
  request: string,
  mode: 'quick_refinement' | 'deep_planning' = 'quick_refinement',
) {
  await waitForProjectList();
  fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
    target: { value: request },
  });

  if (mode === 'deep_planning') {
    fireEvent.click(screen.getByLabelText(/deep planning/i));
  }

  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

  const title = request
    .split(/\r?\n/)
    .find((line) => line.trim().length > 0)
    ?.trim();

  if (title) {
    await screen.findByRole('heading', { name: title });
  }
}

describe('App', () => {
  it('renders the intake form and an empty project list without an AI provider', async () => {
    renderApp();

    await waitForProjectList();

    expect(
      screen.getByRole('heading', { name: /start with an idea\. find the shape\./i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What are you trying to do?' })).toBeInTheDocument();
    expect(screen.getByText('No active projects yet')).toBeInTheDocument();
    expect(screen.getByText(/no account, model, or api key is needed/i)).toBeInTheDocument();
  });

  it('creates a project and preserves the exact original request and selected mode', async () => {
    renderApp();
    const request = '  Build a study planner.\nKeep the first release small.  ';

    await createProject(request, 'deep_planning');

    expect(
      await screen.findByRole('heading', { name: 'Build a study planner.' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.original-request')?.textContent).toBe(request);
    expect(screen.getByText(/deep planning · created/i)).toBeInTheDocument();
    expect(screen.getByText(/no model required/i)).toBeInTheDocument();
  });

  it('reopens a project from the project list', async () => {
    renderApp();
    await createProject('Build a personal budget tool.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Build a personal budget tool.' }));

    expect(
      await screen.findByRole('heading', { name: 'Build a personal budget tool.' }),
    ).toBeInTheDocument();
  });

  it('restores a saved project after the app is unmounted and mounted again', async () => {
    const factory = new IDBFactory();
    const databaseName = 'promptplanner-app-reload';
    const firstRender = renderApp(createTestRepository(factory, databaseName));

    await createProject('Build a persistent reading log.');
    firstRender.unmount();

    renderApp(createTestRepository(factory, databaseName));

    const openButton = await screen.findByRole('button', {
      name: 'Open Build a persistent reading log.',
    });
    fireEvent.click(openButton);

    expect(
      await screen.findByRole('heading', { name: 'Build a persistent reading log.' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.original-request')?.textContent).toBe(
      'Build a persistent reading log.',
    );
  });

  it('renames a project while retaining the original request', async () => {
    renderApp();
    await createProject('Build a reading tracker.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Rename Build a reading tracker.' }));
    fireEvent.change(screen.getByLabelText('Project title'), {
      target: { value: 'Reading tracker' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Reading tracker' })).toBeInTheDocument();
    });
    expect(screen.getByText(/project renamed and saved/i)).toBeInTheDocument();
  });

  it('archives and restores a project', async () => {
    renderApp();
    await createProject('Build a recipe organizer.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Build a recipe organizer.' }));
    expect(await screen.findByText('No active projects yet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archived' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore Build a recipe organizer.' }));

    expect(await screen.findByText(/project restored and saved/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Build a recipe organizer.' }));

    expect(
      await screen.findByRole('heading', { name: 'Build a recipe organizer.' }),
    ).toBeInTheDocument();
  });

  it('requires confirmation before permanently deleting a project', async () => {
    renderApp();
    await createProject('Build a trip planner.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Build a trip planner.' }));

    expect(screen.getByText(/this cannot be undone/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(await screen.findByText('No active projects yet')).toBeInTheDocument();
  });

  it('keeps the request visible and reports failure when a save is rejected', async () => {
    const repository: ProjectRepository = {
      list: async () => [],
      get: async () => null,
      save: async () => {
        throw new ProjectRepositoryError(
          'operation_failed',
          'The browser refused to save this project.',
        );
      },
      delete: async () => undefined,
    };

    renderApp(repository);
    await waitForProjectList();

    const request = '  Keep this draft visible if storage fails.  ';
    fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
      target: { value: request },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The browser refused to save this project.',
    );
    expect(screen.getByLabelText(/describe it in your own words/i)).toHaveValue(request);
    expect(screen.getByText('No active projects yet')).toBeInTheDocument();
  });

  it('shows an explicit load error and offers a retry when the repository cannot load', async () => {
    const repository: ProjectRepository = {
      list: async () => {
        throw new ProjectRepositoryError('storage_unavailable', 'IndexedDB is unavailable.');
      },
      get: async () => null,
      save: async () => undefined,
      delete: async () => undefined,
    };

    renderApp(repository);

    expect(
      await screen.findByRole('heading', { name: 'Could not load saved projects' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/indexeddb is unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry loading projects' })).toBeInTheDocument();
  });

  it('shows an actionable error for a blank request', async () => {
    renderApp();
    await waitForProjectList();

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a request before creating a project.',
    );
  });
});
