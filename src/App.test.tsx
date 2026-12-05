import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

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
}

describe('App', () => {
  it('renders the intake form and an empty project list without an AI provider', async () => {
    render(<App />);

    await waitForProjectList();

    expect(
      screen.getByRole('heading', { name: /start with an idea\. find the shape\./i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What are you trying to do?' })).toBeInTheDocument();
    expect(screen.getByText('No active projects yet')).toBeInTheDocument();
    expect(screen.getByText(/no account, model, or api key is needed/i)).toBeInTheDocument();
  });

  it('creates a project and preserves the exact original request and selected mode', async () => {
    render(<App />);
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
    render(<App />);
    await createProject('Build a personal budget tool.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Build a personal budget tool.' }));

    expect(
      await screen.findByRole('heading', { name: 'Build a personal budget tool.' }),
    ).toBeInTheDocument();
  });

  it('renames a project while retaining the original request', async () => {
    render(<App />);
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
    expect(screen.getByText(/project renamed/i)).toBeInTheDocument();
  });

  it('archives and restores a project', async () => {
    render(<App />);
    await createProject('Build a recipe organizer.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive Build a recipe organizer.' }));
    expect(screen.getByText('No active projects yet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Archived' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore Build a recipe organizer.' }));

    expect(screen.getByText(/project restored/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open Build a recipe organizer.' }));

    expect(
      await screen.findByRole('heading', { name: 'Build a recipe organizer.' }),
    ).toBeInTheDocument();
  });

  it('requires confirmation before permanently deleting a project', async () => {
    render(<App />);
    await createProject('Build a trip planner.');

    fireEvent.click(screen.getByRole('button', { name: /back to projects/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Build a trip planner.' }));

    expect(screen.getByText(/this cannot be undone/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(screen.getByText('No active projects yet')).toBeInTheDocument();
  });

  it('shows an actionable error for a blank request', async () => {
    render(<App />);
    await waitForProjectList();

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a request before creating a project.',
    );
  });
});
