import { IDBFactory } from 'fake-indexeddb';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectRepository } from './application/ports/project.repository';
import { ProjectRepositoryError } from './application/ports/project.repository';
import { App } from './App';
import { proposeRequirement } from './domain/project/project.commands';
import {
  createProject as createProjectBrief,
  renameProject,
} from './domain/project/project.lifecycle';
import { parseProjectBrief, type TaskCategory } from './domain/project/project.schema';
import { PROJECT_STARTER_TEMPLATES } from './features/intake/project-templates';
import { MAX_DOCUMENT_IMPORT_BYTES } from './application/use-cases/import-document';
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
  category: TaskCategory = 'general',
) {
  await waitForProjectList();
  fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
    target: { value: request },
  });
  fireEvent.change(screen.getByLabelText('Task category'), {
    target: { value: category },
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

  it('exposes all supported task categories in the intake form', async () => {
    renderApp();
    await waitForProjectList();

    const categorySelect = screen.getByLabelText('Task category');
    expect(categorySelect).toHaveValue('general');

    for (const label of [
      'General task / prompt',
      'Software project',
      'Research',
      'Writing',
      'Data analysis',
      'Debugging',
      'Learning',
      'Business',
    ]) {
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    }
  });

  it('appends a selected starter to the original request and saves its category', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const originalRequest = '  Compare learning strategies for a small study group.  ';
    fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
      target: { value: originalRequest },
    });
    fireEvent.change(screen.getByLabelText('Starter outline (optional)'), {
      target: { value: 'research' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to request' }));

    const template = PROJECT_STARTER_TEMPLATES.find((item) => item.category === 'research');
    expect(template).toBeDefined();

    const expectedRequest = originalRequest + '\n\n' + template!.content;
    expect(screen.getByLabelText(/describe it in your own words/i)).toHaveValue(expectedRequest);
    expect(screen.getByLabelText('Task category')).toHaveValue('research');
    expect(screen.getByLabelText('Starter outline (optional)')).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await screen.findByRole('button', { name: /back to projects/i });

    const [savedProject] = await repository.list();
    expect(savedProject).toMatchObject({
      originalRequest: expectedRequest,
      taskCategory: 'research',
      requirements: [],
      decisions: [],
      assumptions: [],
      questions: [],
      sections: [],
    });
  });

  it('applies the business brief as editable request text without inferring project records', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const originalRequest = 'Plan a campus repair café.';
    fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
      target: { value: originalRequest },
    });
    fireEvent.change(screen.getByLabelText('Starter outline (optional)'), {
      target: { value: 'business' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to request' }));

    const template = PROJECT_STARTER_TEMPLATES.find((item) => item.category === 'business');
    expect(template).toBeDefined();

    const expectedRequest = originalRequest + '\\n\\n' + template!.content;
    expect(screen.getByLabelText(/describe it in your own words/i)).toHaveValue(expectedRequest);
    expect(screen.getByLabelText('Task category')).toHaveValue('business');

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await screen.findByRole('button', { name: /back to projects/i });

    const [savedProject] = await repository.list();
    expect(savedProject).toMatchObject({
      originalRequest: expectedRequest,
      taskCategory: 'business',
      requirements: [],
      decisions: [],
      assumptions: [],
      questions: [],
      sections: [],
    });
  });

  it('rejects a starter that would exceed the original-request character limit', async () => {
    renderApp();
    await waitForProjectList();

    const originalRequest = 'x'.repeat(100_000);
    fireEvent.change(screen.getByLabelText(/describe it in your own words/i), {
      target: { value: originalRequest },
    });
    fireEvent.change(screen.getByLabelText('Starter outline (optional)'), {
      target: { value: 'research' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/exceed the 100,000-character/i);
    expect(screen.getByLabelText(/describe it in your own words/i)).toHaveValue(originalRequest);
    expect(screen.getByLabelText('Task category')).toHaveValue('general');
  });

  it('creates a project and preserves the exact original request and selected mode', async () => {
    renderApp();
    const request = '  Build a study planner.\nKeep the first release small.  ';

    await createProject(request, 'deep_planning');

    expect(
      await screen.findByRole('heading', { name: 'Build a study planner.' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.original-request')?.textContent).toBe(request);
    expect(document.querySelector('.detail-subtitle')?.textContent).toMatch(/deep planning/i);
    expect(screen.getByText(/no model required/i)).toBeInTheDocument();
  });

  it('creates a software-category project and exposes the specification package export', async () => {
    renderApp();
    await createProject('Build a local-first study planner.', 'deep_planning', 'software');

    expect(
      await screen.findByRole('heading', { name: 'Software specification package' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Download software package (.zip)' }),
    ).toBeInTheDocument();
  });

  it('searches project titles and original requests case-insensitively', async () => {
    renderApp();
    await createProject('Study planner\nCreate a weekly study planner with spaced repetition.');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));

    await createProject('Meal planner\nPlan vegetarian dinners and batch-cooking lunches.');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));

    const search = screen.getByRole('searchbox', { name: 'Search projects' });
    fireEvent.change(search, { target: { value: '  MEAL PLANNER  ' } });

    expect(screen.getByRole('heading', { name: 'Meal planner' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Study planner' })).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'batch-cooking lunches' } });

    expect(screen.getByRole('heading', { name: 'Meal planner' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Study planner' })).not.toBeInTheDocument();
  });

  it('clears the search after creating a new project', async () => {
    renderApp();
    await createProject('Existing notes');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), {
      target: { value: 'Existing' },
    });
    await createProject('New project');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));

    expect(screen.getByRole('searchbox', { name: 'Search projects' })).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'New project' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Existing notes' })).toBeInTheDocument();
  });

  it('shows a clearable empty state when a project search has no matches', async () => {
    renderApp();
    await createProject('Research notes\nCompare sources for renewable energy.');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), {
      target: { value: 'an unavailable project' },
    });

    expect(screen.getByRole('heading', { name: 'No matching projects' })).toBeInTheDocument();
    expect(screen.getByText(/no active projects match/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(screen.getByRole('heading', { name: 'Research notes' })).toBeInTheDocument();
  });

  it('combines project search with the active and archived filters', async () => {
    renderApp();
    await createProject('Archive candidate');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Archive candidate' }));
    await screen.findByText(/project archived and saved/i);
    fireEvent.click(screen.getByRole('button', { name: 'Archived' }));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), {
      target: { value: 'archive candidate' },
    });

    expect(screen.getByRole('heading', { name: 'Archive candidate' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));

    expect(screen.getByRole('heading', { name: 'No matching projects' })).toBeInTheDocument();
  });

  it('shows approach comparison for recorded decisions and keeps it provider-gated', async () => {
    const repository = createTestRepository();
    const base = createProjectBrief(
      {
        id: 'approach-comparison-workspace',
        title: 'Approach comparison project',
        originalRequest: 'Compare two persistence approaches for an offline-first application.',
        workflowMode: 'deep_planning',
        taskCategory: 'software',
      },
      { actor: 'user', now: '2026-12-15T12:00:00.000Z' },
    );
    const project = parseProjectBrief({
      ...base,
      decisions: [
        {
          id: 'decision-storage',
          question: 'Which persistence approach should the first release use?',
          context: 'The first release must work offline and has no backend.',
          status: 'pending',
          options: [
            {
              id: 'option-indexeddb',
              label: 'IndexedDB',
              description: 'Structured storage in the current browser profile.',
              advantages: ['Supports structured records.'],
              disadvantages: ['No automatic cross-device synchronization.'],
            },
            {
              id: 'option-hosted',
              label: 'Hosted database',
              description: 'Store plans in a remote database.',
              advantages: ['Can support cross-device access.'],
              disadvantages: ['Requires an operated backend.'],
            },
          ],
          relatedRequirementIds: [],
        },
      ],
    });
    await repository.save(project);

    renderApp(repository);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open Approach comparison project' }),
    );

    expect(
      await screen.findByRole('heading', {
        name: 'Which persistence approach should the first release use?',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compare approaches' })).toBeDisabled();
    expect(
      screen.getByText(/connect Ollama or OpenRouter in Analysis to compare approaches/i),
    ).toBeInTheDocument();
  });

  it('records project revisions and previews the saved snapshot in History', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await createProject('Build a note planner with local persistence.');

    const history = await screen.findByRole('region', { name: 'Revision history' });
    await waitFor(() => {
      expect(within(history).getByText('Revision 1')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Add a requirement you have explicitly decided on'), {
      target: { value: 'The application must preserve notes locally.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add accepted requirement' }));

    await waitFor(() => {
      expect(within(history).getByText('Revision 2')).toBeInTheDocument();
      expect(within(history).getByText('Updated Requirements')).toBeInTheDocument();
    });

    const inspectButtons = within(history).getAllByRole('button', {
      name: 'Inspect snapshot',
    });
    fireEvent.click(inspectButtons[0]!);
    const preview = await screen.findByRole('region', { name: 'Revision 2 snapshot' });
    expect(preview).toHaveTextContent('The application must preserve notes locally.');
    expect(preview).toHaveTextContent('Build a note planner with local persistence.');
  });

  it('creates an independent project copy from a historical revision without changing the source', async () => {
    const repository = createTestRepository();
    const source = createProjectBrief(
      {
        id: 'revision-copy-source',
        title: 'Historical planner',
        originalRequest: 'Build a historical study planner with local persistence.',
        workflowMode: 'deep_planning',
        taskCategory: 'software',
      },
      { actor: 'user', now: '2026-12-15T10:00:00.000Z' },
    );
    const current = renameProject(source, 'Current project state', {
      actor: 'user',
      now: '2026-12-15T10:05:00.000Z',
    });
    await repository.save(source);
    await repository.save(current);

    renderApp(repository);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Current project state' }));

    const history = await screen.findByRole('region', { name: 'Revision history' });
    const copyButton = await within(history).findByRole('button', {
      name: 'Create a separate project from revision 1',
    });
    fireEvent.click(copyButton);

    expect(
      await screen.findByRole('heading', {
        name: 'Historical planner (revision 1 copy)',
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/source project and its history remain unchanged/i),
    ).toBeInTheDocument();

    const savedSource = await repository.get(source.id);
    expect(savedSource).toMatchObject({
      id: source.id,
      title: 'Current project state',
      revision: 2,
      originalRequest: source.originalRequest,
    });
    const sourceRevisions = (await repository.listHistory(source.id)).filter(
      (entry) => entry.kind === 'revision',
    );
    expect(sourceRevisions.map((entry) => entry.revision).sort()).toEqual([1, 2]);

    const projects = await repository.list();
    const copy = projects.find((project) => project.id !== source.id);
    expect(copy).toMatchObject({
      title: 'Historical planner (revision 1 copy)',
      originalRequest: source.originalRequest,
      revision: 1,
      exportHistory: [],
    });
    expect(await repository.listHistory(copy!.id)).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    expect(screen.getByRole('heading', { name: 'Current project state' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Historical planner (revision 1 copy)' }),
    ).toBeInTheDocument();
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
      listHistory: async () => [],
      recordExport: async () => undefined,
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
      listHistory: async () => [],
      recordExport: async () => undefined,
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

  it('adds, edits, navigates to, and reloads a brief section', async () => {
    const repository = createTestRepository();
    const view = renderApp(repository);
    await createProject('Build a study planner.');

    fireEvent.change(screen.getByLabelText('New section title'), {
      target: { value: 'Problem statement' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));

    await screen.findByRole('heading', { name: 'Problem statement' });
    expect(screen.getByRole('link', { name: 'Problem statement' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^#brief-section-/),
    );

    fireEvent.change(screen.getByLabelText('Section content'), {
      target: { value: 'Students need one place to organize study sessions.' },
    });
    fireEvent.change(screen.getByLabelText('Section status'), {
      target: { value: 'in_progress' },
    });
    fireEvent.change(screen.getByLabelText('Section title'), {
      target: { value: 'Learning objectives' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }));

    expect(await screen.findByText('Workspace changes saved locally.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Build a study planner.' }));

    expect(await screen.findByLabelText('Section content')).toHaveValue(
      'Students need one place to organize study sessions.',
    );
    expect(screen.getByLabelText('Section status')).toHaveValue('in_progress');
    view.unmount();
  });

  it('exports a completed section as an Agent Skill after an explicit user selection', async () => {
    renderApp();
    await createProject(
      'Build a software project with reusable repository workflows.',
      'deep_planning',
      'software',
    );

    fireEvent.change(screen.getByLabelText('New section title'), {
      target: { value: 'Review workflow' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add section' }));

    await screen.findByRole('heading', { name: 'Review workflow' });
    expect(screen.getByLabelText('Files included in package')).not.toHaveTextContent(
      'skills/review-workflow/SKILL.md',
    );

    fireEvent.change(screen.getByLabelText('Section description'), {
      target: {
        value:
          'Review a pull request and identify correctness risks. Use when asked to review code changes.',
      },
    });
    fireEvent.change(screen.getByLabelText('Agent export purpose'), {
      target: { value: 'agent_skill' },
    });
    fireEvent.change(screen.getByLabelText('Section content'), {
      target: { value: 'Read the diff, trace changed behavior, and report actionable findings.' },
    });
    fireEvent.change(screen.getByLabelText('Section status'), {
      target: { value: 'complete' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save section' }));

    expect(await screen.findByText('Workspace changes saved locally.')).toBeInTheDocument();
    expect(screen.getByLabelText('Files included in package')).toHaveTextContent(
      'skills/review-workflow/SKILL.md',
    );
  });

  it('adds a user requirement and edits its wording without losing the original text', async () => {
    renderApp();
    await createProject('Build an accessible note app.');

    const originalText = 'The application must support keyboard navigation.';
    fireEvent.change(screen.getByLabelText('Add a requirement you have explicitly decided on'), {
      target: { value: originalText },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add accepted requirement' }));

    expect(await screen.findByText('User-provided')).toBeInTheDocument();
    expect(screen.getByText(originalText)).toBeInTheDocument();
    expect(screen.getByText('accepted')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit wording' }));
    const editedText = 'All core workflows must be keyboard operable.';
    fireEvent.change(screen.getByLabelText('Requirement wording'), {
      target: { value: editedText },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save wording' }));

    expect(await screen.findByText(`Original wording: ${originalText}`)).toBeInTheDocument();
    expect(screen.getByText(editedText)).toBeInTheDocument();
  });

  it('keeps assumptions distinct from requirements and lists unconfirmed ones as open items', async () => {
    renderApp();
    await createProject('Build a local-first planning tool.');

    const statement = 'Users will have a modern browser available.';
    fireEvent.change(screen.getByLabelText(/record something that may be true/i), {
      target: { value: statement },
    });
    fireEvent.change(screen.getByLabelText(/why might this assumption matter/i), {
      target: { value: 'The storage adapter depends on browser support.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add unconfirmed assumption' }));

    expect(await screen.findByText('unconfirmed')).toBeInTheDocument();
    expect(screen.getAllByText(statement)).toHaveLength(2);
    fireEvent.click(screen.getByRole('link', { name: /open items/i }));

    expect(screen.getByRole('heading', { name: 'Open items' })).toBeInTheDocument();
    expect(screen.getAllByText(statement)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm assumption' }));

    await waitFor(() => {
      expect(screen.getByText('No unresolved items have been recorded')).toBeInTheDocument();
    });
    expect(screen.getByText('accepted')).toBeInTheDocument();
  });

  it('requires an explicit user action before an AI-proposed requirement is accepted', async () => {
    const repository = createTestRepository();
    const created = createProjectBrief(
      {
        id: 'workspace-ai-review',
        originalRequest: 'Plan a keyboard-friendly workspace.',
        workflowMode: 'deep_planning',
      },
      { actor: 'user', now: '2026-12-05T12:00:00.000Z' },
    );
    const withProposal = proposeRequirement(
      created,
      {
        id: 'ai-requirement-1',
        text: 'The workspace should support keyboard navigation.',
      },
      { actor: 'ai', now: '2026-12-05T12:01:00.000Z' },
    );
    await repository.save(withProposal);

    renderApp(repository);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open Plan a keyboard-friendly workspace.' }),
    );

    expect(await screen.findByText('AI-proposed')).toBeInTheDocument();
    expect(screen.getByText('proposed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve requirement' }));

    expect(await screen.findByText('accepted')).toBeInTheDocument();
    expect(screen.getByText('AI-proposed')).toBeInTheDocument();
  });

  it('does not display a workspace edit as saved when IndexedDB persistence fails', async () => {
    const project = createProjectBrief(
      {
        id: 'workspace-save-failure',
        originalRequest: 'Build a reliable local workspace.',
        workflowMode: 'quick_refinement',
      },
      { actor: 'user', now: '2026-12-05T12:00:00.000Z' },
    );
    const repository: ProjectRepository = {
      list: async () => [project],
      get: async () => project,
      save: async () => {
        throw new ProjectRepositoryError('operation_failed', 'The browser refused this change.');
      },
      delete: async () => undefined,
      listHistory: async () => [],
      recordExport: async () => undefined,
    };

    renderApp(repository);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Open Build a reliable local workspace.' }),
    );

    const draft = 'The application must preserve local edits.';
    fireEvent.change(screen.getByLabelText('Add a requirement you have explicitly decided on'), {
      target: { value: draft },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add accepted requirement' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The browser refused this change.');
    expect(screen.getByLabelText('Add a requirement you have explicitly decided on')).toHaveValue(
      draft,
    );
    expect(screen.getByText('No requirements recorded yet')).toBeInTheDocument();
  });

  it('copies the deterministic Markdown export to the clipboard', async () => {
    const repository = createTestRepository();
    const project = createProjectBrief(
      {
        id: 'export-copy-project',
        originalRequest: 'Build a local-first note planner.',
        title: 'Export copy test',
        workflowMode: 'quick_refinement',
      },
      { actor: 'user', now: '2026-12-05T12:00:00.000Z' },
    );
    await repository.save(project);

    const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn((markdown: string) => {
      expect(markdown).toContain('# Export copy test');
      return Promise.resolve();
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      renderApp(repository);
      fireEvent.click(await screen.findByRole('button', { name: 'Open Export copy test' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Copy Markdown' }));

      expect(await screen.findByText('PROMPT.md copied to the clipboard.')).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0]?.[0]).toContain('# Export copy test');
      expect(writeText.mock.calls[0]?.[0]).toContain('Build a local-first note planner.');
      const history = screen.getByRole('region', { name: 'Revision history' });
      await waitFor(() => {
        expect(within(history).getByText('PROMPT.md')).toBeInTheDocument();
        expect(within(history).getByText('Generated from project revision 1.')).toBeInTheDocument();
      });
    } finally {
      if (previousClipboard) {
        Object.defineProperty(navigator, 'clipboard', previousClipboard);
      } else {
        Reflect.deleteProperty(navigator, 'clipboard');
      }
    }
  });

  it('downloads a Markdown file with a safe project-based filename', async () => {
    const repository = createTestRepository();
    const project = createProjectBrief(
      {
        id: 'export-download-project',
        originalRequest: 'Build a project documentation planner.',
        title: '  Project / Documentation Planner  ',
        workflowMode: 'deep_planning',
      },
      { actor: 'user', now: '2026-12-05T12:00:00.000Z' },
    );
    await repository.save(project);

    const previousCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const previousRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const createObjectURL = vi.fn((blob: Blob) => {
      expect(blob.type).toBe('text/markdown;charset=utf-8');
      return 'blob:promptplanner-download-test';
    });
    const revokeObjectURL = vi.fn();
    const downloadedFiles: string[] = [];
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFiles.push(this.download);
    });

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });

    try {
      renderApp(repository);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Open Project / Documentation Planner' }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Download .md' }));

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(createObjectURL.mock.calls[0]?.[0].type).toBe('text/markdown;charset=utf-8');
      expect(downloadedFiles).toEqual(['project-documentation-planner.md']);
      await waitFor(() =>
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:promptplanner-download-test'),
      );
    } finally {
      anchorClick.mockRestore();
      if (previousCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', previousCreateObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL');
      }
      if (previousRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', previousRevokeObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'revokeObjectURL');
      }
    }
  });
  it('imports a validated JSON backup as a separate project without replacing the source', async () => {
    const repository = createTestRepository();
    const source = createProjectBrief(
      {
        id: 'backup-source-id',
        originalRequest: 'Build a local-first reading tracker.',
        workflowMode: 'deep_planning',
        taskCategory: 'software',
        title: 'Reading tracker',
      },
      { actor: 'user', now: '2026-12-10T00:00:00.000Z' },
    );
    await repository.save(source);
    renderApp(repository);
    await waitForProjectList();

    const backup = new File([JSON.stringify(source)], 'reading-tracker-backup.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByLabelText('Import a project backup', { selector: 'input' }), {
      target: { files: [backup] },
    });

    expect(
      await screen.findByRole('heading', { name: 'Reading tracker (imported)' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/imported as a separate project/i)).toBeInTheDocument();
    const projects = await repository.list();
    expect(projects).toHaveLength(2);
    expect(projects.find((project) => project.id === 'backup-source-id')).toMatchObject({
      title: 'Reading tracker',
      revision: 1,
    });
    expect(projects.find((project) => project.id !== 'backup-source-id')).toMatchObject({
      title: 'Reading tracker (imported)',
      originalRequest: source.originalRequest,
      revision: 1,
    });
  });

  it('rejects an unsupported backup without changing saved projects', async () => {
    const repository = createTestRepository();
    const source = createProjectBrief(
      {
        id: 'existing-project',
        originalRequest: 'Keep this existing project.',
        workflowMode: 'quick_refinement',
      },
      { actor: 'user', now: '2026-12-10T00:00:00.000Z' },
    );
    await repository.save(source);
    renderApp(repository);
    await waitForProjectList();

    const backup = new File([JSON.stringify({ schemaVersion: 99 })], 'future.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByLabelText('Import a project backup', { selector: 'input' }), {
      target: { files: [backup] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/newer than the supported version/i);
    expect(await repository.list()).toHaveLength(1);
    expect((await repository.list())[0]?.id).toBe('existing-project');
  });
  it('imports Markdown as a draft project while preserving source text and headings', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();
    await createProject('Existing project');
    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search projects' }), {
      target: { value: 'Existing' },
    });

    const markdown = [
      '# Study planner',
      '',
      'A local-first study planning tool.',
      '',
      '## Goals',
      '',
      'Organize revision sessions.',
      '',
      '## Constraints',
      '',
      'Work offline.',
    ].join('\n');
    const file = new File([markdown], 'study-planner.md', { type: 'text/markdown' });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      {
        target: { files: [file] },
      },
    );

    const preview = await screen.findByRole('region', { name: 'Document import preview' });
    expect(within(preview).getByText('Not saved yet')).toBeInTheDocument();
    expect(within(preview).getByLabelText('Proposed import title')).toBeInTheDocument();
    expect(within(preview).getByText('3')).toBeInTheDocument();
    expect(within(preview).getByText('Accepted requirements')).toBeInTheDocument();
    expect(await repository.list()).toHaveLength(1);

    fireEvent.click(within(preview).getByRole('button', { name: 'Create draft project' }));

    expect(
      await screen.findByRole('heading', { name: 'Study planner', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/original document is preserved/i)).toBeInTheDocument();

    const imported = await repository.list();
    expect(imported).toHaveLength(2);
    const importedProject = imported.find((project) => project.title === 'Study planner');
    expect(importedProject).toMatchObject({
      title: 'Study planner',
      originalRequest: markdown,
      taskCategory: 'general',
      workflowMode: 'deep_planning',
      requirements: [],
      decisions: [],
      assumptions: [],
      questions: [],
    });
    expect(importedProject?.sections.map((section) => section.title)).toEqual([
      'Study planner',
      'Study planner / Goals',
      'Study planner / Constraints',
    ]);
    expect(importedProject?.sections.every((section) => section.agentExportTarget === 'none')).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    expect(screen.getByRole('searchbox', { name: 'Search projects' })).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'Study planner' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Existing project' })).toBeInTheDocument();
  });

  it('continues to accept Markdown files identified by their MIME type', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const markdown = '# MIME-typed Markdown\n\nKeep the original content.';
    const file = new File([markdown], 'study-planner', { type: 'text/markdown' });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      {
        target: { files: [file] },
      },
    );

    const preview = await screen.findByRole('region', { name: 'Document import preview' });
    expect(within(preview).getByLabelText('Proposed import title')).toBeInTheDocument();
    expect(await repository.list()).toHaveLength(0);

    fireEvent.click(within(preview).getByRole('button', { name: 'Create draft project' }));

    expect(
      await screen.findByRole('heading', { name: 'MIME-typed Markdown', level: 1 }),
    ).toBeInTheDocument();
    expect((await repository.list())[0]?.originalRequest).toBe(markdown);
  });

  it('imports plain text without interpreting Markdown-looking lines', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const plainText = [
      '# This line is plain text, not a heading',
      '',
      '## Neither is this line.',
      'Keep the complete source exactly as written.',
      '',
    ].join('\n');
    const file = new File([plainText], 'study-notes.txt', { type: 'text/plain' });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      {
        target: { files: [file] },
      },
    );

    const preview = await screen.findByRole('region', { name: 'Document import preview' });
    expect(within(preview).getByText(/Plain text/)).toBeInTheDocument();
    expect(within(preview).getByLabelText('Proposed import title')).toBeInTheDocument();
    expect(await repository.list()).toHaveLength(0);

    fireEvent.click(within(preview).getByRole('button', { name: 'Create draft project' }));

    expect(
      await screen.findByRole('heading', { name: 'study-notes', level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/original text is preserved in one editable section/i),
    ).toBeInTheDocument();

    const imported = await repository.list();
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      title: 'study-notes',
      originalRequest: plainText,
      taskCategory: 'general',
      workflowMode: 'deep_planning',
      requirements: [],
      decisions: [],
      assumptions: [],
      questions: [],
    });
    expect(imported[0]?.sections).toHaveLength(1);
    expect(imported[0]?.sections[0]).toMatchObject({
      title: 'study-notes',
      content: plainText,
      status: 'in_progress',
      agentExportTarget: 'none',
    });
  });

  it('cancels a document import preview without creating a project', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const markdown = '# Preview only\n\nThis document should not be saved unless confirmed.';
    const file = new File([markdown], 'preview-only.md', { type: 'text/markdown' });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      { target: { files: [file] } },
    );

    const preview = await screen.findByRole('region', { name: 'Document import preview' });
    expect(await repository.list()).toHaveLength(0);

    fireEvent.click(within(preview).getByRole('button', { name: 'Cancel import' }));

    expect(
      screen.queryByRole('region', { name: 'Document import preview' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Document import cancelled. No project was created.'),
    ).toBeInTheDocument();
    expect(await repository.list()).toHaveLength(0);
  });

  it('rejects an unsupported text-like extension before saving', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const file = new File(['name,description\nA,Example'], 'records.csv', {
      type: 'text/plain',
    });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      {
        target: { files: [file] },
      },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /choose a \.md, \.markdown, or \.txt file/i,
    );
    expect(await repository.list()).toHaveLength(0);
  });

  it('rejects an oversized document without creating a project', async () => {
    const repository = createTestRepository();
    renderApp(repository);
    await waitForProjectList();

    const file = new File(['x'.repeat(MAX_DOCUMENT_IMPORT_BYTES + 1)], 'large.md', {
      type: 'text/markdown',
    });
    fireEvent.change(
      screen.getByLabelText('Import a prompt or text document', { selector: 'input' }),
      {
        target: { files: [file] },
      },
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/exceeds the 1 MB import limit/i);
    expect(await repository.list()).toHaveLength(0);
  });
});
