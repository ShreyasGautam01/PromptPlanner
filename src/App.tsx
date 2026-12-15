import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { ProjectRepository } from './application/ports/project.repository';
import {
  archiveProject,
  createProject,
  renameProject,
  restoreProject,
} from './domain/project/project.lifecycle';
import type { DomainCommandContext } from './domain/project/project.commands';
import {
  ProjectExportHistoryEntrySchema,
  type NewProjectExportHistoryEntry,
  type ProjectHistoryRecord,
  type ProjectRevisionHistoryEntry,
} from './domain/project/project-history';
import {
  MAX_PROJECT_REQUEST_LENGTH,
  type ProjectBrief,
  type TaskCategory,
  type WorkflowMode,
} from './domain/project/project.schema';
import {
  appendProjectStarterTemplate,
  getProjectStarterTemplate,
  PROJECT_STARTER_TEMPLATES,
  type StarterTemplateCategory,
} from './features/intake/project-templates';
import {
  createImportedProject,
  MAX_PROJECT_BACKUP_BYTES,
} from './application/use-cases/import-project';
import { createProjectFromMarkdown } from './application/use-cases/import-markdown';
import { createProjectFromPlainText } from './application/use-cases/import-plain-text';
import { createProjectCopyFromRevision } from './application/use-cases/restore-project-revision';
import { MAX_DOCUMENT_IMPORT_BYTES } from './application/use-cases/import-document';

const ProjectWorkspace = lazy(() =>
  import('./features/workspace/ProjectWorkspace').then((module) => ({
    default: module.ProjectWorkspace,
  })),
);

type ProjectFilter = 'active' | 'archived';

interface PendingDocumentImport {
  project: ProjectBrief;
  fileName: string;
  format: 'Markdown' | 'Plain text';
}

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

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('The selected file could not be read as text.'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('The selected file could not be read.'));
    reader.readAsText(file);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The action could not be completed. Please try again.';
}

export interface AppProps {
  repository: ProjectRepository;
}

export function App({ repository }: AppProps) {
  const [projects, setProjects] = useState<ProjectBrief[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [request, setRequest] = useState('');
  const [workflowMode, setWorkflowMode] = useState<WorkflowMode>('quick_refinement');
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('general');
  const [starterTemplateCategory, setStarterTemplateCategory] = useState<
    StarterTemplateCategory | ''
  >('');
  const [filter, setFilter] = useState<ProjectFilter>('active');
  const [projectSearch, setProjectSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingDocumentImport, setPendingDocumentImport] = useState<PendingDocumentImport | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteConfirmationId, setDeleteConfirmationId] = useState<string | null>(null);
  const [historyEntries, setHistoryEntries] = useState<ProjectHistoryRecord[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0);
  const previousHistoryProjectId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    repository
      .list()
      .then((savedProjects) => {
        if (!cancelled) {
          setProjects(savedProjects);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [repository]);

  useEffect(() => {
    if (previousHistoryProjectId.current !== selectedProjectId) {
      previousHistoryProjectId.current = selectedProjectId;
      setHistoryEntries([]);
    }

    if (!selectedProjectId) {
      setHistoryError(null);
      setIsHistoryLoading(false);
      return;
    }

    let cancelled = false;
    setIsHistoryLoading(true);
    setHistoryError(null);

    repository
      .listHistory(selectedProjectId)
      .then((records) => {
        if (!cancelled) setHistoryEntries(records);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setHistoryError(getErrorMessage(error));
          setHistoryEntries([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repository, selectedProjectId, historyRefreshToken]);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const projectSearchQuery = projectSearch.trim().toLowerCase();
  const visibleProjects = projects
    .filter((project) =>
      filter === 'archived' ? Boolean(project.archivedAt) : !project.archivedAt,
    )
    .filter(
      (project) =>
        !projectSearchQuery ||
        project.title.toLowerCase().includes(projectSearchQuery) ||
        project.originalRequest.toLowerCase().includes(projectSearchQuery),
    )
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));

  function clearFeedback() {
    setErrorMessage(null);
    setNotice(null);
  }

  async function retryLoad() {
    setIsLoading(true);
    setLoadError(null);

    try {
      setProjects(await repository.list());
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }

  function renderFeedback() {
    if (!errorMessage && !notice) {
      return null;
    }

    return (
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
    );
  }

  function handleAppendStarterTemplate() {
    const template = getProjectStarterTemplate(starterTemplateCategory);

    if (!template) {
      return;
    }

    const nextRequest = appendProjectStarterTemplate(request, template);
    if (nextRequest.length > MAX_PROJECT_REQUEST_LENGTH) {
      setErrorMessage('The starter outline would exceed the 100,000-character request limit.');
      return;
    }

    clearFeedback();
    setRequest(nextRequest);
    setTaskCategory(template.category);
    setStarterTemplateCategory('');
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setPendingDocumentImport(null);

    if (!request.trim()) {
      setErrorMessage('Enter a request before creating a project.');
      return;
    }

    setIsSaving(true);

    try {
      const project = createProject(
        {
          id: crypto.randomUUID(),
          originalRequest: request,
          workflowMode,
          taskCategory,
        },
        commandContext(),
      );

      await repository.save(project);
      setProjects((current) => [project, ...current]);
      setRequest('');
      setFilter('active');
      setProjectSearch('');
      setSelectedProjectId(project.id);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleImportBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';

    if (!file) {
      return;
    }

    clearFeedback();
    setPendingDocumentImport(null);

    if (file.size > MAX_PROJECT_BACKUP_BYTES) {
      setErrorMessage('This backup exceeds the 2 MB import limit.');
      return;
    }

    setIsSaving(true);

    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readFileAsText(file));
      } catch (error) {
        if (error instanceof SyntaxError) {
          throw new Error('This file is not valid JSON.');
        }
        throw error;
      }

      const imported = createImportedProject(parsed, {
        newProjectId: crypto.randomUUID(),
        importedAt: new Date().toISOString(),
      });
      await repository.save(imported);
      setProjects((current) => [imported, ...current]);
      setFilter('active');
      setProjectSearch('');
      setSelectedProjectId(imported.id);
      setNotice('Backup imported as a separate project. Your existing projects were not replaced.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleImportTextDocument(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';

    if (!file) {
      return;
    }

    clearFeedback();
    setPendingDocumentImport(null);

    const isMarkdown = /\.(?:md|markdown)$/i.test(file.name) || file.type === 'text/markdown';
    const isPlainText = /\.txt$/i.test(file.name);
    if (!isMarkdown && !isPlainText) {
      setErrorMessage('Choose a .md, .markdown, or .txt file.');
      return;
    }

    if (file.size > MAX_DOCUMENT_IMPORT_BYTES) {
      setErrorMessage('This document exceeds the 1 MB import limit.');
      return;
    }

    setIsSaving(true);

    try {
      const sourceText = await readFileAsText(file);
      const importOptions = {
        projectId: crypto.randomUUID(),
        importedAt: new Date().toISOString(),
        fileName: file.name,
        newSectionId: () => crypto.randomUUID(),
      };
      const project = isMarkdown
        ? createProjectFromMarkdown(sourceText, importOptions)
        : createProjectFromPlainText(sourceText, importOptions);

      setPendingDocumentImport({
        project,
        fileName: file.name,
        format: isMarkdown ? 'Markdown' : 'Plain text',
      });
      setNotice(
        'Document preview ready. Review the extracted structure before creating a project.',
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDocumentImport() {
    const pending = pendingDocumentImport;
    if (!pending) {
      return;
    }

    clearFeedback();
    setIsSaving(true);

    try {
      await repository.save(pending.project);
      setProjects((current) => [pending.project, ...current]);
      setPendingDocumentImport(null);
      setFilter('active');
      setProjectSearch('');
      setSelectedProjectId(pending.project.id);
      setNotice(
        pending.format === 'Markdown'
          ? 'Markdown imported as a draft. The original document is preserved; extracted headings are editable sections, not accepted requirements.'
          : 'Plain text imported as a draft. The original text is preserved in one editable section, not accepted requirements.',
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  function handleCancelDocumentImport() {
    setPendingDocumentImport(null);
    clearFeedback();
    setNotice('Document import cancelled. No project was created.');
  }

  async function handleRename(event: FormEvent<HTMLFormElement>, project: ProjectBrief) {
    event.preventDefault();
    clearFeedback();
    setIsSaving(true);

    try {
      const renamed = renameProject(project, renameDraft, commandContext());
      await repository.save(renamed);
      setProjects((current) => current.map((item) => (item.id === renamed.id ? renamed : item)));
      setRenamingProjectId(null);
      setNotice('Project renamed and saved.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchive(project: ProjectBrief) {
    clearFeedback();
    setIsSaving(true);

    try {
      const archived = archiveProject(project, commandContext());
      await repository.save(archived);
      setProjects((current) => current.map((item) => (item.id === archived.id ? archived : item)));
      setNotice('Project archived and saved. You can restore it from the archived list.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRestore(project: ProjectBrief) {
    clearFeedback();
    setIsSaving(true);

    try {
      const restored = restoreProject(project, commandContext());
      await repository.save(restored);
      setProjects((current) => current.map((item) => (item.id === restored.id ? restored : item)));
      setNotice('Project restored and saved. Switch to Active to open it.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(project: ProjectBrief) {
    clearFeedback();
    setIsSaving(true);

    try {
      await repository.delete(project.id);
      setProjects((current) => current.filter((item) => item.id !== project.id));
      setDeleteConfirmationId(null);
      setRenamingProjectId(null);
      if (selectedProjectId === project.id) {
        setSelectedProjectId(null);
      }
      setNotice('Project permanently deleted.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleWorkspaceSave(nextProject: ProjectBrief): Promise<boolean> {
    clearFeedback();
    setIsSaving(true);

    try {
      await repository.save(nextProject);
      setProjects((current) =>
        current.map((item) => (item.id === nextProject.id ? nextProject : item)),
      );
      setNotice('Workspace changes saved locally.');
      setHistoryRefreshToken((current) => current + 1);
      return true;
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRestoreRevisionAsCopy(entry: ProjectRevisionHistoryEntry): Promise<void> {
    clearFeedback();
    setIsSaving(true);

    try {
      const copy = createProjectCopyFromRevision(entry, {
        newProjectId: crypto.randomUUID(),
        restoredAt: new Date().toISOString(),
      });
      await repository.save(copy);
      setProjects((current) => [copy, ...current]);
      setFilter('active');
      setProjectSearch('');
      setSelectedProjectId(copy.id);
      setNotice(
        'Created a separate copy from revision ' +
          entry.revision +
          '. The source project and its history remain unchanged.',
      );
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRecordExport(record: NewProjectExportHistoryEntry): Promise<void> {
    const historyEntry = ProjectExportHistoryEntrySchema.parse({
      ...record,
      id: crypto.randomUUID(),
      kind: 'export',
      generatedAt: new Date().toISOString(),
    });
    await repository.recordExport(historyEntry);
    setHistoryRefreshToken((current) => current + 1);
  }

  function retryHistory(): void {
    setHistoryRefreshToken((current) => current + 1);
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
              <button
                className="button button-small button-primary"
                disabled={isSaving}
                type="submit"
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
              <button
                className="button button-small button-quiet"
                disabled={isSaving}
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
            disabled={isSaving}
            onClick={() => (project.archivedAt ? handleRestore(project) : openProject(project))}
            type="button"
          >
            {project.archivedAt ? 'Restore' : 'Open project'}
          </button>
          <button
            aria-label={'Rename ' + project.title}
            className="button button-small button-quiet"
            disabled={isSaving}
            onClick={() => beginRename(project)}
            type="button"
          >
            Rename
          </button>
          {!project.archivedAt && (
            <button
              aria-label={'Archive ' + project.title}
              className="button button-small button-quiet"
              disabled={isSaving}
              onClick={() => handleArchive(project)}
              type="button"
            >
              Archive
            </button>
          )}
          <button
            aria-label={'Delete ' + project.title}
            className="button button-small button-quiet"
            disabled={isSaving}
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
                disabled={isSaving}
                onClick={() => handleDelete(project)}
                type="button"
              >
                Delete permanently
              </button>
              <button
                className="button button-small button-quiet"
                disabled={isSaving}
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
      ) : loadError ? (
        <section className="state-panel storage-error" aria-labelledby="storage-error-title">
          <span className="storage-error-mark" aria-hidden="true">
            !
          </span>
          <h1 id="storage-error-title">Could not load saved projects</h1>
          <p>{loadError}</p>
          <p>
            Your saved records have not been intentionally removed. Enable browser storage for this
            site, close other PromptPlanner tabs if they are blocking an upgrade, and retry.
          </p>
          <button className="button button-primary" onClick={retryLoad} type="button">
            Retry loading projects
          </button>
        </section>
      ) : selectedProject ? (
        <section className="project-detail" aria-labelledby="project-detail-title">
          {renderFeedback()}
          <Suspense
            fallback={
              <div className="workspace-panel" role="status" aria-live="polite">
                Loading project workspace…
              </div>
            }
          >
            <ProjectWorkspace
              isSaving={isSaving}
              onBack={() => setSelectedProjectId(null)}
              onSave={handleWorkspaceSave}
              project={selectedProject}
              historyEntries={historyEntries}
              isHistoryLoading={isHistoryLoading}
              historyError={historyError}
              onRetryHistory={retryHistory}
              onRecordExport={handleRecordExport}
              onRestoreRevisionAsCopy={handleRestoreRevisionAsCopy}
            />
          </Suspense>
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

          {renderFeedback()}

          <section className="project-import-panel" aria-labelledby="project-import-title">
            <div>
              <span className="section-kicker">Restore or move work</span>
              <h2 id="project-import-title">Import a project backup</h2>
              <p>
                Restore a PromptPlanner JSON backup as a new project. Existing projects are never
                overwritten.
              </p>
            </div>
            <label
              className="button button-quiet project-import-button"
              htmlFor="project-backup-file"
            >
              {isSaving ? 'Importing…' : 'Choose backup file'}
            </label>
            <input
              id="project-backup-file"
              aria-label="Import a project backup"
              className="project-import-input"
              type="file"
              accept=".json,application/json"
              disabled={isSaving}
              onChange={(event) => void handleImportBackup(event)}
            />
            <p className="project-import-hint">
              JSON backups up to 2 MB · Older supported schema versions are migrated on import.
            </p>
          </section>

          <section
            className="project-import-panel markdown-import-panel"
            aria-labelledby="document-import-title"
          >
            <div>
              <span className="section-kicker">Start from existing material</span>
              <h2 id="document-import-title">Import a prompt, specification, or text file</h2>
              <p>
                Bring an existing .md, .markdown, or .txt file into a new draft project. Markdown
                headings become editable sections; plain text stays in one editable section. The
                complete original text is preserved and no content becomes an accepted requirement.
              </p>
            </div>
            <label
              className="button button-quiet project-import-button"
              htmlFor="document-import-file"
            >
              {isSaving
                ? 'Reading…'
                : pendingDocumentImport
                  ? 'Choose another document'
                  : 'Choose document'}
            </label>
            <input
              id="document-import-file"
              aria-label="Import a prompt or text document"
              className="project-import-input"
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              disabled={isSaving}
              onChange={(event) => void handleImportTextDocument(event)}
            />
            <p className="project-import-hint">
              Text documents up to 1 MB · Markdown headings are recognized; plain text is not
              parsed. No AI provider is called during import.
            </p>
          </section>

          {pendingDocumentImport && (
            <section className="document-import-preview" aria-label="Document import preview">
              <div className="document-import-preview-heading">
                <div>
                  <span className="section-kicker">Review before saving</span>
                  <h2>Document import preview</h2>
                  <p>
                    {pendingDocumentImport.fileName} · {pendingDocumentImport.format} ·{' '}
                    {pendingDocumentImport.project.originalRequest.length.toLocaleString()}{' '}
                    characters
                  </p>
                </div>
                <span className="provenance-chip">Not saved yet</span>
              </div>
              <div className="document-import-preview-meta">
                <div>
                  <span>Proposed project title</span>
                  <strong aria-label="Proposed import title">
                    {pendingDocumentImport.project.title}
                  </strong>
                </div>
                <div>
                  <span>Editable sections</span>
                  <strong>{pendingDocumentImport.project.sections.length}</strong>
                </div>
                <div>
                  <span>Accepted requirements</span>
                  <strong>0</strong>
                </div>
                <div>
                  <span>Saved project changes</span>
                  <strong>None</strong>
                </div>
              </div>
              <div className="document-import-preview-sections">
                <h3>Extracted sections</h3>
                <ol>
                  {pendingDocumentImport.project.sections.map((section) => (
                    <li key={section.id}>
                      <strong>{section.title}</strong>
                      <p>{(section.content ?? '').trim().slice(0, 240) || 'No section text.'}</p>
                    </li>
                  ))}
                </ol>
              </div>
              <details className="document-import-source-preview">
                <summary>Preview original source text</summary>
                <pre>{pendingDocumentImport.project.originalRequest.slice(0, 1_200)}</pre>
                {pendingDocumentImport.project.originalRequest.length > 1_200 && (
                  <p className="project-import-hint">
                    Preview limited to 1,200 characters. The complete original text will be
                    preserved in the new project.
                  </p>
                )}
              </details>
              <p className="document-import-safety-note">
                The full source stays in the project’s original request. Imported sections remain
                editable draft material; no requirements, decisions, or assumptions are inferred.
                Nothing is written to IndexedDB until you create the draft project.
              </p>
              <div className="workspace-actions document-import-preview-actions">
                <button
                  className="button button-primary"
                  disabled={isSaving}
                  onClick={() => void handleConfirmDocumentImport()}
                  type="button"
                >
                  {isSaving ? 'Saving…' : 'Create draft project'}
                </button>
                <button
                  className="button button-quiet"
                  disabled={isSaving}
                  onClick={handleCancelDocumentImport}
                  type="button"
                >
                  Cancel import
                </button>
              </div>
            </section>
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
                  maxLength={MAX_PROJECT_REQUEST_LENGTH}
                  disabled={isSaving}
                  onChange={(event) => setRequest(event.target.value)}
                  placeholder="For example: I want to build a personal finance app that helps me track spending, set budgets, and understand where my money goes…"
                  rows={7}
                  value={request}
                />
                <div className="input-meta">
                  <span>Your wording is preserved exactly.</span>
                  <span>
                    {request.length.toLocaleString()} /{' '}
                    {MAX_PROJECT_REQUEST_LENGTH.toLocaleString()}
                  </span>
                </div>

                <div className="task-category-field">
                  <label htmlFor="task-category-select">Task category</label>
                  <select
                    id="task-category-select"
                    disabled={isSaving}
                    onChange={(event) => setTaskCategory(event.target.value as TaskCategory)}
                    value={taskCategory}
                  >
                    <option value="general">General task / prompt</option>
                    <option value="software">Software project</option>
                    <option value="research">Research</option>
                    <option value="writing">Writing</option>
                    <option value="data_analysis">Data analysis</option>
                    <option value="debugging">Debugging</option>
                    <option value="learning">Learning</option>
                    <option value="business">Business</option>
                  </select>
                  <p>
                    The category is included in AI analysis context. Software projects also enable
                    the specification-package export.
                  </p>
                </div>

                <div className="starter-template-field">
                  <label htmlFor="starter-template-select">Starter outline (optional)</label>
                  <div className="starter-template-controls">
                    <select
                      id="starter-template-select"
                      disabled={isSaving}
                      onChange={(event) =>
                        setStarterTemplateCategory(
                          event.target.value as StarterTemplateCategory | '',
                        )
                      }
                      value={starterTemplateCategory}
                    >
                      <option value="">Choose an outline</option>
                      {PROJECT_STARTER_TEMPLATES.map((template) => (
                        <option key={template.category} value={template.category}>
                          {template.label}
                        </option>
                      ))}
                    </select>
                    <button
                      className="button button-small button-quiet"
                      disabled={isSaving || !starterTemplateCategory}
                      onClick={handleAppendStarterTemplate}
                      type="button"
                    >
                      Add to request
                    </button>
                  </div>
                  <p>
                    {PROJECT_STARTER_TEMPLATES.find(
                      (template) => template.category === starterTemplateCategory,
                    )?.description ?? 'Choose an outline to see what it covers.'}{' '}
                    Adding it appends editable draft text without replacing your wording.
                    Placeholder text is not an approved requirement.
                  </p>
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
                      disabled={isSaving}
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
                      disabled={isSaving}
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

                <button
                  className="button button-primary create-button"
                  disabled={isSaving}
                  type="submit"
                >
                  {isSaving ? 'Saving project…' : 'Create project'}
                  <span aria-hidden="true">→</span>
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
                  disabled={isSaving}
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
                  disabled={isSaving}
                  onClick={() => {
                    setFilter('archived');
                    clearFeedback();
                  }}
                  type="button"
                >
                  Archived
                </button>
              </div>

              {projects.length > 0 && (
                <div className="project-search">
                  <label htmlFor="project-search-input">Search projects</label>
                  <input
                    autoComplete="off"
                    disabled={isSaving}
                    id="project-search-input"
                    onChange={(event) => setProjectSearch(event.target.value)}
                    placeholder="Title or original request"
                    type="search"
                    value={projectSearch}
                  />
                </div>
              )}

              {visibleProjects.length === 0 ? (
                projects.length > 0 && projectSearchQuery ? (
                  <div className="empty-state">
                    <h3>No matching projects</h3>
                    <p>
                      No {filter} projects match “{projectSearch.trim()}”. Try a different search.
                    </p>
                    <button
                      className="button button-small button-quiet"
                      onClick={() => setProjectSearch('')}
                      type="button"
                    >
                      Clear search
                    </button>
                  </div>
                ) : (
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
                )
              ) : (
                <ul className="project-list">{visibleProjects.map(renderProjectCard)}</ul>
              )}
            </section>
          </div>
        </div>
      )}

      <footer className="footer">
        <span>Local-first by design. Your intent stays yours.</span>
        <span className="build-status">PP-028 · Local revision history</span>
      </footer>
    </main>
  );
}
