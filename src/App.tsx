import { useEffect, useState, type FormEvent } from 'react';
import {
  archiveProject,
  createProject,
  renameProject,
  restoreProject,
} from './domain/project/project.lifecycle';
import type { DomainCommandContext } from './domain/project/project.commands';
import type { ProjectBrief, WorkflowMode } from './domain/project/project.schema';

type ProjectFilter = 'active' | 'archived';

function commandContext(): DomainCommandContext {
  return { actor: 'user', now: new Date().toISOString() };
}

function workflowLabel(mode: WorkflowMode): string {
  return mode === 'quick_refinement' ? 'Quick refinement' : 'Deep planning';
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The action could not be completed. Please try again.';
}

export function App() {
  const [projects, setProjects] = useState<ProjectBrief[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [request, setRequest] = useState('');
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>('quick_refinement');
  const [filter, setFilter] = useState<ProjectFilter>('active');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    // PP-004 uses an in-memory collection. PP-005 will replace this bootstrap
    // with the repository's asynchronous load operation.
    Promise.resolve().then(() => {
      if (!cancelled) {
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const visibleProjects = projects
    .filter((project) =>
      filter === 'archived' ? Boolean(project.archivedAt) : !project.archivedAt,
    )
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));

  function clearFeedback() {
    setErrorMessage(null);
    setNotice(null);
  }

  function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    try {
      if (!request.trim()) {
        throw new Error('Enter a request before creating a project.');
      }

      const project = createProject(
        {
          id: crypto.randomUUID(),
          originalRequest: request,
          workflowMode,
        },
        commandContext(),
      );

      setProjects((current) => [project, ...current]);
      setRequest('');
      setFilter('active');
      setSelectedProjectId(project.id);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  function handleRename(event: FormEvent<HTMLFormElement>, project: ProjectBrief) {
    event.preventDefault();
    clearFeedback();

    try {
      const renamed = renameProject(project, renameDraft, commandContext());
      setProjects((current) => current.map((item) => (item.id === renamed.id ? renamed : item)));
      setRenamingProjectId(null);
      setNotice('Project renamed.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  function handleArchive(project: ProjectBrief) {
    clearFeedback();

    try {
      const archived = archiveProject(project, commandContext());
      setProjects((current) => current.map((item) => (item.id === archived.id ? archived : item)));
      setNotice('Project archived. You can restore it from the archived list.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  function handleRestore(project: ProjectBrief) {
    clearFeedback();

    try {
      const restored = restoreProject(project, commandContext());
      setProjects((current) => current.map((item) => (item.id === restored.id ? restored : item)));
      setNotice('Project restored. Switch to Active to open it.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  function handleDelete(project: ProjectBrief) {
    setProjects((current) => current.filter((item) => item.id !== project.id));
    setDeleteConfirmationId(null);
    setRenamingProjectId(null);
    if (selectedProjectId === project.id) {
      setSelectedProjectId(null);
    }
    setNotice('Project permanently deleted from this session.');
    setErrorMessage(null);
  }

  function beginRename(project: ProjectBrief) {
    clearFeedback();
    setRenamingProjectId(project.id);
    setRenameDraft(project.title);
    setDeleteConfirmationId(null);
  }

  function openProject(project: ProjectBrief) {
    clearFeedback();
    setSelectedProjectId(project.id);
  }

  function renderProjectCard(project: ProjectBrief) {
    const isRenaming = renamingProjectId === project.id;
    const isConfirmingDelete = deleteConfirmationId === project.id;

    return (
      <li className="project-card" key={project.id}>
        <div className="project-card-top">
          <span className="project-mode">{workflowLabel(project.workflowMode)}</span>
          <span className="project-date">Updated {formatDate(project.updatedAt)}</span>
        </div>

        {isRenaming ? (
          <form className="rename-form" onSubmit={(event) => handleRename(event, project)}>
            <label htmlFor="rename-project-input">Project title</label>
            <div className="rename-controls">
              <input
                autoFocus
                id="rename-project-input"
                maxLength={160}
                onChange={(event) => setRenameDraft(event.target.value)}
                value={renameDraft}
              />
              <button className="button button-small button-primary" type="submit">
                Save
              </button>
              <button
                className="button button-small button-quiet"
                onClick={() => setRenamingProjectId(null)}
                type="button"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <h3 className="project-title">{project.title}</h3>
        )}

        <p className="project-excerpt">
          {project.originalRequest.replace(/\s+/g, ' ').slice(0, 180)}
          {project.originalRequest.length > 180 ? '…' : ''}
        </p>

        <div className="project-actions">
          <button
            aria-label={(project.archivedAt ? 'Restore ' : 'Open ') + project.title}
            className="button button-small button-primary"
            onClick={() => (project.archivedAt ? handleRestore(project) : openProject(project))}
            type="button"
          >
            {project.archivedAt ? 'Restore' : 'Open project'}
          </button>
          <button
            aria-label={'Rename ' + project.title}
            className="button button-small button-quiet"
            onClick={() => beginRename(project)}
            type="button"
          >
            Rename
          </button>
          {!project.archivedAt && (
            <button
              aria-label={'Archive ' + project.title}
              className="button button-small button-quiet"
              onClick={() => handleArchive(project)}
              type="button"
            >
              Archive
            </button>
          )}
          <button
            aria-label={'Delete ' + project.title}
            className="button button-small button-quiet"
            onClick={() => setDeleteConfirmationId(project.id)}
            type="button"
          >
            Delete
          </button>
        </div>

        {isConfirmingDelete && (
          <div className="delete-confirmation" role="group" aria-label="Confirm project deletion">
            <p>Delete this project permanently? This cannot be undone.</p>
            <div className="project-actions">
              <button
                className="button button-small button-danger"
                onClick={() => handleDelete(project)}
                type="button"
              >
                Delete permanently
              </button>
              <button
                className="button button-small button-quiet"
                onClick={() => setDeleteConfirmationId(null)}
                type="button"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </li>
    );
  }

  return (
    <main className="page-shell app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="PromptPlanner home">
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span>PromptPlanner</span>
        </a>
        <span className="topbar-note">A clearer starting point for complex work</span>
      </header>

      {isLoading ? (
        <section className="state-panel" role="status" aria-live="polite">
          <span className="loading-mark" aria-hidden="true" />
          <p>Opening your project space…</p>
        </section>
      ) : selectedProject ? (
        <section className="project-detail" aria-labelledby="project-detail-title">
          <button className="back-link" onClick={() => setSelectedProjectId(null)} type="button">
            <span aria-hidden="true">←</span> Back to projects
          </button>
          <p className="eyebrow">
            <span className="status-dot" aria-hidden="true" />
            Project workspace · Manual mode
          </p>
          <div className="detail-heading">
            <div>
              <h1 id="project-detail-title">{selectedProject.title}</h1>
              <p className="detail-subtitle">
                {workflowLabel(selectedProject.workflowMode)} · Created{' '}
                {formatDate(selectedProject.createdAt)}
              </p>
            </div>
            <span className="manual-badge">No model required</span>
          </div>
          <section className="request-panel" aria-labelledby="original-request-title">
            <div className="panel-heading">
              <div>
                <span className="section-kicker">Source of truth</span>
                <h2 id="original-request-title">Original request</h2>
              </div>
              <span className="revision-label">Revision {selectedProject.revision}</span>
            </div>
            <pre className="original-request">{selectedProject.originalRequest}</pre>
          </section>
          <div className="next-step-panel">
            <span className="section-kicker">Your next step</span>
            <h2>Turn the request into a structured brief.</h2>
            <p>
              This project is ready for manual planning. You can continue without connecting an AI
              provider; the requirement editor and structured workspace arrive in the next slices.
            </p>
          </div>
        </section>
      ) : (
        <div className="home-content">
          <section className="intro">
            <p className="eyebrow">
              <span className="status-dot" aria-hidden="true" />
              Your thinking space, before the prompt
            </p>
            <h1>
              Start with an idea.
              <br />
              <span>Find the shape.</span>
            </h1>
            <p className="intro-copy">
              Put the rough version into words. Choose how deeply to plan, then keep the original
              request intact while you refine it.
            </p>
          </section>

          {(errorMessage || notice) && (
            <div className={errorMessage ? 'feedback feedback-error' : 'feedback feedback-success'}>
              <p role={errorMessage ? 'alert' : 'status'}>{errorMessage ?? notice}</p>
              <button
                aria-label="Dismiss message"
                className="feedback-dismiss"
                onClick={clearFeedback}
                type="button"
              >
                ×
              </button>
            </div>
          )}

          <div className="workspace-grid">
            <section className="intake-panel" aria-labelledby="intake-title">
              <div className="panel-heading">
                <div>
                  <span className="section-kicker">01 / New project</span>
                  <h2 id="intake-title">What are you trying to do?</h2>
                </div>
                <span className="step-number">01</span>
              </div>
              <form onSubmit={handleCreateProject}>
                <label className="field-label" htmlFor="project-request">
                  Describe it in your own words
                </label>
                <textarea
                  id="project-request"
                  maxLength={100000}
                  onChange={(event) => setRequest(event.target.value)}
                  placeholder="For example: I want to build a personal finance app that helps me track spending, set budgets, and understand where my money goes…"
                  rows={7}
                  value={request}
                />
                <div className="input-meta">
                  <span>Your wording is preserved exactly.</span>
                  <span>{request.length.toLocaleString()} / 100,000</span>
                </div>

                <fieldset className="mode-picker">
                  <legend>Choose a planning depth</legend>
                  <label
                    className={
                      workflowMode === 'quick_refinement'
                        ? 'mode-option mode-selected'
                        : 'mode-option'
                    }
                  >
                    <input
                      checked={workflowMode === 'quick_refinement'}
                      name="workflow-mode"
                      onChange={() => setWorkflowMode('quick_refinement')}
                      type="radio"
                      value="quick_refinement"
                    />
                    <span className="mode-radio" aria-hidden="true" />
                    <span className="mode-copy">
                      <strong>Quick refinement</strong>
                      <span>Shape a focused prompt with minimal overhead.</span>
                    </span>
                    <span className="mode-duration">Light</span>
                  </label>
                  <label
                    className={
                      workflowMode === 'deep_planning' ? 'mode-option mode-selected' : 'mode-option'
                    }
                  >
                    <input
                      checked={workflowMode === 'deep_planning'}
                      name="workflow-mode"
                      onChange={() => setWorkflowMode('deep_planning')}
                      type="radio"
                      value="deep_planning"
                    />
                    <span className="mode-radio" aria-hidden="true" />
                    <span className="mode-copy">
                      <strong>Deep planning</strong>
                      <span>Explore requirements, trade-offs, and acceptance criteria.</span>
                    </span>
                    <span className="mode-duration">Thorough</span>
                  </label>
                </fieldset>

                <button className="button button-primary create-button" type="submit">
                  Create project <span aria-hidden="true">→</span>
                </button>
                <p className="manual-note">No account, model, or API key is needed.</p>
              </form>
            </section>

            <section className="projects-panel" aria-labelledby="projects-title">
              <div className="panel-heading">
                <div>
                  <span className="section-kicker">02 / Your work</span>
                  <h2 id="projects-title">Projects</h2>
                </div>
                <span className="project-count">{projects.length}</span>
              </div>
              <div className="filter-tabs" role="group" aria-label="Project list filter">
                <button
                  aria-pressed={filter === 'active'}
                  className={filter === 'active' ? 'filter-tab filter-active' : 'filter-tab'}
                  onClick={() => {
                    setFilter('active');
                    clearFeedback();
                  }}
                  type="button"
                >
                  Active
                </button>
                <button
                  aria-pressed={filter === 'archived'}
                  className={filter === 'archived' ? 'filter-tab filter-active' : 'filter-tab'}
                  onClick={() => {
                    setFilter('archived');
                    clearFeedback();
                  }}
                  type="button"
                >
                  Archived
                </button>
              </div>

              {visibleProjects.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-mark" aria-hidden="true">
                    {filter === 'active' ? '↗' : '⌁'}
                  </span>
                  <h3>{filter === 'active' ? 'No active projects yet' : 'Nothing archived'}</h3>
                  <p>
                    {filter === 'active'
                      ? 'Your next idea can start here. Create a project from the request you have in mind.'
                      : 'Archived projects stay here until you restore or delete them.'}
                  </p>
                </div>
              ) : (
                <ul className="project-list">{visibleProjects.map(renderProjectCard)}</ul>
              )}
            </section>
          </div>
        </div>
      )}

      <footer className="footer">
        <span>Local-first by design. Your intent stays yours.</span>
        <span className="build-status">PP-004 · Session-only until local persistence is added</span>
      </footer>
    </main>
  );
}
