import { lazy, Suspense, useCallback, useState, type FormEvent } from 'react';
import {
  acceptAssumption,
  acceptRequirement,
  addProjectSection,
  addUserAssumption,
  addUserRequirement,
  deferAssumption,
  deferRequirement,
  editRequirementText,
  rejectAssumption,
  rejectRequirement,
  updateProjectSection,
  type DomainCommandContext,
} from '../../domain/project/project.commands';
import type { ProjectBrief, ProjectSection } from '../../domain/project/project.schema';
import type {
  NewProjectExportHistoryEntry,
  ProjectHistoryRecord,
  ProjectRevisionHistoryEntry,
} from '../../domain/project/project-history';
import { MarkdownExportPanel } from '../export/MarkdownExportPanel';
import { ProjectBackupPanel } from '../export/ProjectBackupPanel';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import { buildDecisionOptionContext } from '../../application/use-cases/explain-option';
import { buildApproachComparisonContext } from '../../application/use-cases/compare-approaches';
import { ApproachComparisonButton } from '../options/ApproachComparisonButton';
import { OptionExplanationButton } from '../options/OptionExplanationButton';
import { ProjectHistoryPanel } from './ProjectHistoryPanel';

const SoftwarePackageExportPanel = lazy(() =>
  import('../export/SoftwarePackageExportPanel').then((module) => ({
    default: module.SoftwarePackageExportPanel,
  })),
);
const IntentAnalysisPanel = lazy(() =>
  import('../analysis/IntentAnalysisPanel').then((module) => ({
    default: module.IntentAnalysisPanel,
  })),
);
const EvaluationWorkbench = lazy(() =>
  import('../evaluation/EvaluationWorkbench').then((module) => ({
    default: module.EvaluationWorkbench,
  })),
);
const ClarificationPanel = lazy(() =>
  import('../clarification/ClarificationPanel').then((module) => ({
    default: module.ClarificationPanel,
  })),
);
const ConsistencyReviewPanel = lazy(() =>
  import('../consistency/ConsistencyReviewPanel').then((module) => ({
    default: module.ConsistencyReviewPanel,
  })),
);

interface ProjectWorkspaceProps {
  project: ProjectBrief;
  isSaving: boolean;
  onBack: () => void;
  onSave: (nextProject: ProjectBrief) => Promise<boolean>;
  historyEntries: ProjectHistoryRecord[];
  isHistoryLoading: boolean;
  historyError: string | null;
  onRetryHistory: () => void;
  onRecordExport: (record: NewProjectExportHistoryEntry) => Promise<void>;
  onRestoreRevisionAsCopy: (entry: ProjectRevisionHistoryEntry) => Promise<void>;
}

type SectionDraft = {
  title: string;
  description: string;
  content: string;
  status: ProjectSection['status'];
  agentExportTarget: ProjectSection['agentExportTarget'];
};

function commandContext(): DomainCommandContext {
  return { actor: 'user', now: new Date().toISOString() };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The change could not be prepared. Please review the entry and try again.';
}

function labelFor(value: string): string {
  return value.replace(/_/g, ' ');
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

function provenanceLabel(provenance: ProjectBrief['requirements'][number]['provenance']): string {
  switch (provenance) {
    case 'user':
      return 'User-provided';
    case 'ai_proposed':
      return 'AI-proposed';
    case 'derived_from_decision':
      return 'Derived from decision';
  }
}

function makeSectionKey(title: string, sections: ProjectSection[]): string {
  const base =
    title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 56) || 'section';

  let candidate = base;
  let suffix = 2;

  while (sections.some((section) => section.key === candidate)) {
    candidate = `${base.slice(0, 64 - String(suffix).length - 1)}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

export function ProjectWorkspace({
  project,
  isSaving,
  onBack,
  onSave,
  historyEntries,
  isHistoryLoading,
  historyError,
  onRetryHistory,
  onRecordExport,
  onRestoreRevisionAsCopy,
}: ProjectWorkspaceProps) {
  const [evaluationSession, setEvaluationSession] = useState<EvaluationProviderSession | null>(
    null,
  );
  const [hostedDisclosureAccepted, setHostedDisclosureAccepted] = useState(false);
  const [isEvaluationRunning, setIsEvaluationRunning] = useState(false);
  const handleProviderSessionChange = useCallback(
    (session: EvaluationProviderSession | null) => setEvaluationSession(session),
    [],
  );
  const handleHostedDisclosureChange = useCallback(
    (accepted: boolean) => setHostedDisclosureAccepted(accepted),
    [],
  );
  const handleEvaluationRunningChange = useCallback(
    (running: boolean) => setIsEvaluationRunning(running),
    [],
  );
  const [commandError, setCommandError] = useState<string | null>(null);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, SectionDraft>>({});
  const [newRequirement, setNewRequirement] = useState('');
  const [newRequirementSectionId, setNewRequirementSectionId] = useState('');
  const [editingRequirementId, setEditingRequirementId] = useState<string | null>(null);
  const [requirementDraft, setRequirementDraft] = useState('');
  const [newAssumption, setNewAssumption] = useState('');
  const [newAssumptionRationale, setNewAssumptionRationale] = useState('');

  const orderedSections = [...project.sections].sort((left, right) => left.order - right.order);
  const unresolvedRequirements = project.requirements.filter(
    (item) => item.status === 'proposed' || item.status === 'deferred',
  );
  const unresolvedAssumptions = project.assumptions.filter(
    (item) => item.status === 'unconfirmed' || item.status === 'deferred',
  );
  const unresolvedQuestions = project.questions.filter(
    (item) => item.status === 'open' || item.status === 'deferred',
  );
  const unresolvedDecisions = project.decisions.filter(
    (item) => item.status === 'pending' || item.status === 'deferred',
  );
  const unresolvedConsistencyFindings = project.consistencyFindings.filter(
    (item) => item.status === 'open' || item.status === 'deferred',
  );
  const unresolvedCount =
    unresolvedRequirements.length +
    unresolvedAssumptions.length +
    unresolvedQuestions.length +
    unresolvedDecisions.length +
    unresolvedConsistencyFindings.length;

  async function performCommand(
    command: () => ProjectBrief,
    onSuccess?: () => void,
  ): Promise<void> {
    setCommandError(null);

    try {
      const nextProject = command();
      if (nextProject === project) {
        onSuccess?.();
        return;
      }

      if (await onSave(nextProject)) {
        onSuccess?.();
      }
    } catch (error) {
      setCommandError(getErrorMessage(error));
    }
  }

  function getSectionDraft(section: ProjectSection): SectionDraft {
    return (
      sectionDrafts[section.id] ?? {
        title: section.title,
        description: section.description ?? '',
        content: section.content ?? '',
        status: section.status,
        agentExportTarget: section.agentExportTarget,
      }
    );
  }

  function updateSectionDraft(section: ProjectSection, patch: Partial<SectionDraft>) {
    setSectionDrafts((current) => ({
      ...current,
      [section.id]: { ...getSectionDraft(section), ...patch },
    }));
  }

  function handleAddSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newSectionTitle.trim();

    if (!title) {
      return;
    }

    void performCommand(
      () =>
        addProjectSection(
          project,
          {
            id: crypto.randomUUID(),
            key: makeSectionKey(title, project.sections),
            title,
          },
          commandContext(),
        ),
      () => setNewSectionTitle(''),
    );
  }

  function handleAddRequirement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!newRequirement.trim()) {
      return;
    }

    void performCommand(
      () =>
        addUserRequirement(
          project,
          {
            id: crypto.randomUUID(),
            text: newRequirement,
            ...(newRequirementSectionId ? { sectionId: newRequirementSectionId } : {}),
          },
          commandContext(),
        ),
      () => {
        setNewRequirement('');
        setNewRequirementSectionId('');
      },
    );
  }

  function handleAddAssumption(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!newAssumption.trim()) {
      return;
    }

    void performCommand(
      () =>
        addUserAssumption(
          project,
          {
            id: crypto.randomUUID(),
            statement: newAssumption,
            ...(newAssumptionRationale.trim() ? { rationale: newAssumptionRationale } : {}),
          },
          commandContext(),
        ),
      () => {
        setNewAssumption('');
        setNewAssumptionRationale('');
      },
    );
  }

  return (
    <div className="workspace-shell">
      <button className="back-link" disabled={isSaving} onClick={onBack} type="button">
        <span aria-hidden="true">←</span> Back to projects
      </button>

      <div className="detail-heading workspace-heading">
        <div>
          <p className="eyebrow">
            <span className="status-dot" aria-hidden="true" />
            Project workspace · Manual mode
          </p>
          <h1 id="project-detail-title">{project.title}</h1>
          <p className="detail-subtitle">
            {project.workflowMode === 'quick_refinement' ? 'Quick refinement' : 'Deep planning'} ·
            Created {formatDate(project.createdAt)} · Revision {project.revision}
          </p>
        </div>
        <span className="manual-badge">No model required</span>
      </div>

      {commandError && (
        <p className="feedback feedback-error" role="alert">
          {commandError}
        </p>
      )}

      <MarkdownExportPanel project={project} onExported={onRecordExport} />
      <ProjectBackupPanel project={project} onExported={onRecordExport} />
      {project.taskCategory === 'software' && (
        <Suspense
          fallback={
            <p className="workspace-hint" role="status">
              Loading software export tools…
            </p>
          }
        >
          <SoftwarePackageExportPanel project={project} onExported={onRecordExport} />
        </Suspense>
      )}
      <Suspense
        fallback={
          <p className="workspace-hint" role="status">
            Loading AI analysis…
          </p>
        }
      >
        <IntentAnalysisPanel
          project={project}
          isSaving={isSaving}
          isEvaluationRunning={isEvaluationRunning}
          onProviderSessionChange={handleProviderSessionChange}
          onHostedDisclosureChange={handleHostedDisclosureChange}
          onSave={onSave}
        />
      </Suspense>
      <Suspense
        fallback={
          <p className="workspace-hint" role="status">
            Loading evaluation workbench…
          </p>
        }
      >
        <EvaluationWorkbench
          session={evaluationSession}
          onRunningChange={handleEvaluationRunningChange}
        />
      </Suspense>
      <Suspense
        fallback={
          <p className="workspace-hint" role="status">
            Loading clarifications…
          </p>
        }
      >
        <ClarificationPanel
          project={project}
          isSaving={isSaving}
          onSave={onSave}
          session={evaluationSession}
          hostedDisclosureAccepted={hostedDisclosureAccepted}
        />
      </Suspense>
      <Suspense
        fallback={
          <p className="workspace-hint" role="status">
            Loading consistency review…
          </p>
        }
      >
        <ConsistencyReviewPanel project={project} isSaving={isSaving} onSave={onSave} />
      </Suspense>

      <div className="workspace-layout">
        <nav className="workspace-nav" aria-label="Project section navigation">
          <span className="section-kicker">Workspace</span>
          <a href="#workspace-overview">Overview</a>
          <a href="#workspace-requirements">Requirements</a>
          <a href="#workspace-clarifications">Clarifications</a>
          <a href="#workspace-consistency">Consistency</a>
          <a href="#workspace-decisions">Decisions</a>
          <a href="#workspace-assumptions">Assumptions</a>
          <a href="#workspace-open-items">
            Open items <span className="nav-count">{unresolvedCount}</span>
          </a>
          <a href="#workspace-history">History</a>

          {orderedSections.length > 0 && (
            <>
              <span className="section-kicker workspace-nav-subheading">Brief sections</span>
              {orderedSections.map((section) => (
                <a href={`#brief-section-${section.id}`} key={section.id}>
                  {section.title}
                </a>
              ))}
            </>
          )}
        </nav>

        <div className="workspace-content">
          <section className="workspace-panel" id="workspace-overview">
            <div className="workspace-panel-heading">
              <div>
                <span className="section-kicker">Source of truth</span>
                <h2>Original request</h2>
              </div>
              <span className="revision-label">Revision {project.revision}</span>
            </div>
            <pre className="original-request">{project.originalRequest}</pre>
            <p className="workspace-hint">
              This is the exact text you submitted. It is preserved as immutable history while the
              brief below is developed.
            </p>

            <div className="workspace-panel-heading section-list-heading">
              <div>
                <span className="section-kicker">Structure</span>
                <h2>Brief sections</h2>
              </div>
              <span className="project-count">{orderedSections.length}</span>
            </div>
            <p className="workspace-copy">
              Add only the sections that are useful for this project. Sections can remain
              unfinished, be deferred, or be marked not applicable.
            </p>
            <form className="inline-create-form" onSubmit={handleAddSection}>
              <label className="field-label" htmlFor="new-section-title">
                New section title
              </label>
              <div className="inline-form-row">
                <input
                  id="new-section-title"
                  maxLength={160}
                  onChange={(event) => setNewSectionTitle(event.target.value)}
                  placeholder="For example: User roles"
                  required
                  value={newSectionTitle}
                />
                <button className="button button-primary" disabled={isSaving} type="submit">
                  Add section
                </button>
              </div>
            </form>
          </section>

          <section className="workspace-panel" id="workspace-requirements">
            <div className="workspace-panel-heading">
              <div>
                <span className="section-kicker">What the project must do</span>
                <h2>Requirements</h2>
              </div>
              <span className="project-count">{project.requirements.length}</span>
            </div>

            <form className="workspace-entry-form" onSubmit={handleAddRequirement}>
              <label className="field-label" htmlFor="new-requirement">
                Add a requirement you have explicitly decided on
              </label>
              <textarea
                id="new-requirement"
                onChange={(event) => setNewRequirement(event.target.value)}
                placeholder="The application must…"
                required
                rows={3}
                value={newRequirement}
              />
              {orderedSections.length > 0 && (
                <div className="form-field">
                  <label className="field-label" htmlFor="requirement-section">
                    Brief section
                  </label>
                  <select
                    id="requirement-section"
                    onChange={(event) => setNewRequirementSectionId(event.target.value)}
                    value={newRequirementSectionId}
                  >
                    <option value="">Not assigned to a section</option>
                    {orderedSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button className="button button-primary" disabled={isSaving} type="submit">
                Add accepted requirement
              </button>
              <p className="workspace-hint">
                Requirements entered here are recorded as user-provided and accepted. Model
                suggestions will appear as proposals and require your explicit decision.
              </p>
            </form>

            {project.requirements.length === 0 ? (
              <div className="workspace-empty">
                <h3>No requirements recorded yet</h3>
                <p>
                  Add a decision you have already made, or wait for a future analysis to propose
                  items for review.
                </p>
              </div>
            ) : (
              <div className="workspace-card-list">
                {project.requirements.map((requirement) => {
                  const canAccept =
                    requirement.status === 'proposed' || requirement.status === 'deferred';
                  const canReject =
                    requirement.status === 'proposed' ||
                    requirement.status === 'accepted' ||
                    requirement.status === 'deferred';
                  const canDefer =
                    requirement.status === 'proposed' || requirement.status === 'accepted';
                  const isEditing = editingRequirementId === requirement.id;

                  return (
                    <article
                      className="workspace-item"
                      id={'requirement-' + requirement.id}
                      key={requirement.id}
                    >
                      <div className="workspace-item-meta">
                        <span className={`status-chip status-${requirement.status}`}>
                          {labelFor(requirement.status)}
                        </span>
                        <span className="provenance-chip">
                          {provenanceLabel(requirement.provenance)}
                        </span>
                      </div>

                      {isEditing ? (
                        <form
                          className="workspace-edit-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void performCommand(
                              () =>
                                editRequirementText(
                                  project,
                                  requirement.id,
                                  requirementDraft,
                                  commandContext(),
                                ),
                              () => setEditingRequirementId(null),
                            );
                          }}
                        >
                          {requirement.provenance === 'ai_proposed' ? (
                            <div
                              className="requirement-wording-comparison"
                              aria-label="Original and proposed wording editor"
                            >
                              <div className="requirement-wording-column">
                                <span className="field-label">Original user request</span>
                                <p>{project.originalRequest}</p>
                              </div>
                              <div className="requirement-wording-column">
                                <label
                                  className="field-label"
                                  htmlFor={`edit-requirement-${requirement.id}`}
                                >
                                  Revised requirement wording
                                </label>
                                <textarea
                                  id={`edit-requirement-${requirement.id}`}
                                  onChange={(event) => setRequirementDraft(event.target.value)}
                                  required
                                  rows={5}
                                  value={requirementDraft}
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <label
                                className="field-label"
                                htmlFor={`edit-requirement-${requirement.id}`}
                              >
                                Requirement wording
                              </label>
                              <textarea
                                id={`edit-requirement-${requirement.id}`}
                                onChange={(event) => setRequirementDraft(event.target.value)}
                                required
                                rows={3}
                                value={requirementDraft}
                              />
                            </>
                          )}
                          <div className="workspace-actions">
                            <button
                              className="button button-small button-primary"
                              disabled={isSaving}
                              type="submit"
                            >
                              Save wording
                            </button>
                            <button
                              className="button button-small button-quiet"
                              disabled={isSaving}
                              onClick={() => setEditingRequirementId(null)}
                              type="button"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          {requirement.provenance === 'ai_proposed' ? (
                            <div
                              className="requirement-wording-comparison"
                              aria-label="Original and proposed wording"
                            >
                              <div className="requirement-wording-column">
                                <span className="field-label">Original user request</span>
                                <p>{project.originalRequest}</p>
                              </div>
                              <div className="requirement-wording-column">
                                <span className="field-label">
                                  {requirement.status === 'accepted'
                                    ? 'Approved requirement wording'
                                    : 'AI-proposed requirement wording'}
                                </span>
                                <p>{requirement.text}</p>
                              </div>
                            </div>
                          ) : (
                            <p className="workspace-item-text">{requirement.text}</p>
                          )}
                          {requirement.originalText && (
                            <p className="original-wording">
                              {requirement.provenance === 'ai_proposed'
                                ? 'Initial AI wording, preserved before your first edit: '
                                : 'Original wording: '}
                              {requirement.originalText}
                            </p>
                          )}
                          {requirement.rationale && (
                            <p className="workspace-hint">Rationale: {requirement.rationale}</p>
                          )}
                          <div className="workspace-actions">
                            <button
                              className="button button-small button-quiet"
                              disabled={isSaving}
                              onClick={() => {
                                setRequirementDraft(requirement.text);
                                setEditingRequirementId(requirement.id);
                              }}
                              type="button"
                            >
                              Edit wording
                            </button>
                            {canAccept && (
                              <button
                                className="button button-small button-primary"
                                disabled={isSaving}
                                onClick={() =>
                                  void performCommand(() =>
                                    acceptRequirement(project, requirement.id, commandContext()),
                                  )
                                }
                                type="button"
                              >
                                Approve requirement
                              </button>
                            )}
                            {canReject && (
                              <button
                                className="button button-small button-quiet"
                                disabled={isSaving}
                                onClick={() =>
                                  void performCommand(() =>
                                    rejectRequirement(project, requirement.id, commandContext()),
                                  )
                                }
                                type="button"
                              >
                                Reject
                              </button>
                            )}
                            {canDefer && (
                              <button
                                className="button button-small button-quiet"
                                disabled={isSaving}
                                onClick={() =>
                                  void performCommand(() =>
                                    deferRequirement(project, requirement.id, commandContext()),
                                  )
                                }
                                type="button"
                              >
                                Defer
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="workspace-panel" id="workspace-decisions">
            <div className="workspace-panel-heading">
              <div>
                <span className="section-kicker">Choices with downstream effects</span>
                <h2>Decisions</h2>
              </div>
              <span className="project-count">{project.decisions.length}</span>
            </div>
            {project.decisions.length === 0 ? (
              <div className="workspace-empty">
                <h3>No decisions recorded yet</h3>
                <p>
                  Decisions will appear here when a workflow records explicit alternatives and
                  outcomes.
                </p>
              </div>
            ) : (
              <div className="workspace-card-list">
                {project.decisions.map((decision) => {
                  const selected = decision.options.find(
                    (option) => option.id === decision.selectedOptionId,
                  );
                  return (
                    <article
                      className="workspace-item"
                      id={'decision-' + decision.id}
                      key={decision.id}
                    >
                      <div className="workspace-item-meta">
                        <span className={'status-chip status-' + decision.status}>
                          {labelFor(decision.status)}
                        </span>
                        <span className="provenance-chip">{decision.options.length} options</span>
                      </div>
                      <h3>{decision.question}</h3>
                      <p className="workspace-item-text">{decision.context}</p>
                      {selected && (
                        <p className="workspace-hint">
                          Selected: {selected.label}
                          {decision.rationale ? ' · ' + decision.rationale : ''}
                        </p>
                      )}
                      {!selected && decision.customSelection && (
                        <p className="workspace-hint">Selected: {decision.customSelection}</p>
                      )}
                      <ApproachComparisonButton
                        context={buildApproachComparisonContext(project, decision)}
                        session={evaluationSession}
                        hostedDisclosureAccepted={hostedDisclosureAccepted}
                      />
                      {decision.options.map((option) => (
                        <div className="workspace-hint" key={option.id}>
                          <p>
                            <strong>{option.label}:</strong> {option.description}
                          </p>
                          {option.advantages.length > 0 && (
                            <p>Advantages: {option.advantages.join('; ')}</p>
                          )}
                          {option.disadvantages.length > 0 && (
                            <p>Disadvantages: {option.disadvantages.join('; ')}</p>
                          )}
                          {option.costImplications && <p>Cost: {option.costImplications}</p>}
                          <OptionExplanationButton
                            context={buildDecisionOptionContext(project, decision, option)}
                            session={evaluationSession}
                            hostedDisclosureAccepted={hostedDisclosureAccepted}
                          />
                        </div>
                      ))}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="workspace-panel" id="workspace-assumptions">
            <div className="workspace-panel-heading">
              <div>
                <span className="section-kicker">Premises to examine</span>
                <h2>Assumptions</h2>
              </div>
              <span className="project-count">{project.assumptions.length}</span>
            </div>
            <form className="workspace-entry-form" onSubmit={handleAddAssumption}>
              <label className="field-label" htmlFor="new-assumption">
                Record something that may be true but is not confirmed
              </label>
              <textarea
                id="new-assumption"
                onChange={(event) => setNewAssumption(event.target.value)}
                placeholder="We are assuming that…"
                required
                rows={3}
                value={newAssumption}
              />
              <label className="field-label" htmlFor="assumption-rationale">
                Why might this assumption matter? (optional)
              </label>
              <textarea
                id="assumption-rationale"
                onChange={(event) => setNewAssumptionRationale(event.target.value)}
                placeholder="This affects…"
                rows={2}
                value={newAssumptionRationale}
              />
              <button className="button button-primary" disabled={isSaving} type="submit">
                Add unconfirmed assumption
              </button>
            </form>

            {project.assumptions.length === 0 ? (
              <div className="workspace-empty">
                <h3>No assumptions recorded</h3>
                <p>Keep uncertain premises separate from accepted requirements.</p>
              </div>
            ) : (
              <div className="workspace-card-list">
                {project.assumptions.map((assumption) => {
                  const canAccept =
                    assumption.status === 'unconfirmed' || assumption.status === 'deferred';
                  const canReject =
                    assumption.status === 'unconfirmed' ||
                    assumption.status === 'accepted' ||
                    assumption.status === 'deferred';
                  const canDefer =
                    assumption.status === 'unconfirmed' || assumption.status === 'accepted';

                  return (
                    <article className="workspace-item" key={assumption.id}>
                      <div className="workspace-item-meta">
                        <span className={`status-chip status-${assumption.status}`}>
                          {labelFor(assumption.status)}
                        </span>
                        <span className="provenance-chip">
                          {provenanceLabel(assumption.provenance)}
                        </span>
                      </div>
                      <p className="workspace-item-text">{assumption.statement}</p>
                      {assumption.rationale && (
                        <p className="workspace-hint">Why it matters: {assumption.rationale}</p>
                      )}
                      <div className="workspace-actions">
                        {canAccept && (
                          <button
                            className="button button-small button-primary"
                            disabled={isSaving}
                            onClick={() =>
                              void performCommand(() =>
                                acceptAssumption(project, assumption.id, commandContext()),
                              )
                            }
                            type="button"
                          >
                            Confirm assumption
                          </button>
                        )}
                        {canReject && (
                          <button
                            className="button button-small button-quiet"
                            disabled={isSaving}
                            onClick={() =>
                              void performCommand(() =>
                                rejectAssumption(project, assumption.id, commandContext()),
                              )
                            }
                            type="button"
                          >
                            Reject assumption
                          </button>
                        )}
                        {canDefer && (
                          <button
                            className="button button-small button-quiet"
                            disabled={isSaving}
                            onClick={() =>
                              void performCommand(() =>
                                deferAssumption(project, assumption.id, commandContext()),
                              )
                            }
                            type="button"
                          >
                            Defer assumption
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="workspace-panel" id="workspace-open-items">
            <div className="workspace-panel-heading">
              <div>
                <span className="section-kicker">Not yet settled</span>
                <h2>Open items</h2>
              </div>
              <span className="project-count">{unresolvedCount}</span>
            </div>
            {unresolvedCount === 0 ? (
              <div className="workspace-empty">
                <h3>No unresolved items have been recorded</h3>
                <p>
                  This means no open questions, pending decisions, unconfirmed assumptions,
                  unreviewed requirements, or unresolved consistency findings are currently stored
                  in this brief. It is not an automated completeness assessment.
                </p>
              </div>
            ) : (
              <div className="workspace-card-list">
                {unresolvedRequirements.map((requirement) => (
                  <article className="workspace-item" key={requirement.id}>
                    <div className="workspace-item-meta">
                      <span className="status-chip status-proposed">
                        Requirement · {labelFor(requirement.status)}
                      </span>
                    </div>
                    <p className="workspace-item-text">{requirement.text}</p>
                    <a className="workspace-inline-link" href="#workspace-requirements">
                      Review requirement
                    </a>
                  </article>
                ))}
                {unresolvedAssumptions.map((assumption) => (
                  <article className="workspace-item" key={assumption.id}>
                    <div className="workspace-item-meta">
                      <span className="status-chip status-unconfirmed">
                        Assumption · {labelFor(assumption.status)}
                      </span>
                    </div>
                    <p className="workspace-item-text">{assumption.statement}</p>
                    <a className="workspace-inline-link" href="#workspace-assumptions">
                      Review assumption
                    </a>
                  </article>
                ))}
                {unresolvedQuestions.map((question) => (
                  <article className="workspace-item" key={question.id}>
                    <div className="workspace-item-meta">
                      <span className="status-chip status-deferred">
                        Question · {labelFor(question.status)}
                      </span>
                    </div>
                    <p className="workspace-item-text">{question.prompt}</p>
                    <p className="workspace-hint">{question.whyItMatters}</p>
                    <a className="workspace-inline-link" href="#workspace-clarifications">
                      Review clarification
                    </a>
                  </article>
                ))}
                {unresolvedDecisions.map((decision) => (
                  <article className="workspace-item" key={decision.id}>
                    <div className="workspace-item-meta">
                      <span className="status-chip status-deferred">
                        Decision · {labelFor(decision.status)}
                      </span>
                    </div>
                    <p className="workspace-item-text">{decision.question}</p>
                    <p className="workspace-hint">{decision.context}</p>
                    <a className="workspace-inline-link" href={'#decision-' + decision.id}>
                      Review decision
                    </a>
                  </article>
                ))}
                {unresolvedConsistencyFindings.map((finding) => (
                  <article className="workspace-item" key={finding.id}>
                    <div className="workspace-item-meta">
                      <span className="status-chip status-open">
                        Consistency · {labelFor(finding.status)}
                      </span>
                    </div>
                    <p className="workspace-item-text">{finding.title}</p>
                    <p className="workspace-hint">{finding.explanation}</p>
                    <a
                      className="workspace-inline-link"
                      href={'#consistency-finding-' + finding.id}
                    >
                      Review consistency finding
                    </a>
                  </article>
                ))}
              </div>
            )}
          </section>

          <ProjectHistoryPanel
            key={project.id}
            entries={historyEntries}
            isLoading={isHistoryLoading}
            isSaving={isSaving}
            error={historyError}
            onRetry={onRetryHistory}
            onRestoreAsCopy={onRestoreRevisionAsCopy}
          />

          {orderedSections.map((section) => {
            const draft = getSectionDraft(section);

            return (
              <section
                className="workspace-panel brief-section-panel"
                id={`brief-section-${section.id}`}
                key={section.id}
              >
                <div className="workspace-panel-heading">
                  <div>
                    <span className="section-kicker">Brief section · {section.key}</span>
                    <h2>{section.title}</h2>
                  </div>
                  <span className={`status-chip status-${section.status}`}>
                    {labelFor(section.status)}
                  </span>
                </div>
                {section.description && <p className="workspace-copy">{section.description}</p>}
                <form
                  className="workspace-edit-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void performCommand(
                      () => updateProjectSection(project, section.id, draft, commandContext()),
                      () =>
                        setSectionDrafts((current) => {
                          const next = { ...current };
                          delete next[section.id];
                          return next;
                        }),
                    );
                  }}
                >
                  <div className="form-field">
                    <label className="field-label" htmlFor={`section-title-${section.id}`}>
                      Section title
                    </label>
                    <input
                      className="section-title-input"
                      id={`section-title-${section.id}`}
                      maxLength={160}
                      onChange={(event) =>
                        updateSectionDraft(section, { title: event.target.value })
                      }
                      required
                      value={draft.title}
                    />
                  </div>
                  <label className="field-label" htmlFor={`section-description-${section.id}`}>
                    Section description
                  </label>
                  <textarea
                    id={`section-description-${section.id}`}
                    maxLength={2000}
                    onChange={(event) =>
                      updateSectionDraft(section, { description: event.target.value })
                    }
                    placeholder="For an Agent Skill, describe what it does and when to use it."
                    rows={2}
                    value={draft.description}
                  />
                  <div className="form-field">
                    <label className="field-label" htmlFor={`section-export-target-${section.id}`}>
                      Agent export purpose
                    </label>
                    <select
                      id={`section-export-target-${section.id}`}
                      onChange={(event) =>
                        updateSectionDraft(section, {
                          agentExportTarget: event.target
                            .value as ProjectSection['agentExportTarget'],
                        })
                      }
                      value={draft.agentExportTarget}
                    >
                      <option value="none">Do not include in agent exports</option>
                      <option value="repository_instructions">
                        Repository-specific instructions (AGENTS.md)
                      </option>
                      <option value="agent_skill">
                        Reusable workflow (Agent Skill / SKILL.md)
                      </option>
                    </select>
                    {draft.agentExportTarget === 'agent_skill' && (
                      <p className="workspace-hint">
                        Complete this section and provide a description of what the workflow does
                        and when an agent should use it. Its section key becomes the skill name.
                      </p>
                    )}
                  </div>
                  <label className="field-label" htmlFor={`section-content-${section.id}`}>
                    Section content
                  </label>
                  <textarea
                    id={`section-content-${section.id}`}
                    maxLength={50000}
                    onChange={(event) =>
                      updateSectionDraft(section, { content: event.target.value })
                    }
                    placeholder="Write the information that belongs in this section…"
                    rows={6}
                    value={draft.content}
                  />
                  <div className="form-field">
                    <label className="field-label" htmlFor={`section-status-${section.id}`}>
                      Section status
                    </label>
                    <select
                      id={`section-status-${section.id}`}
                      onChange={(event) =>
                        updateSectionDraft(section, {
                          status: event.target.value as ProjectSection['status'],
                        })
                      }
                      value={draft.status}
                    >
                      <option value="not_started">Not started</option>
                      <option value="in_progress">In progress</option>
                      <option value="complete">Complete</option>
                      <option value="not_applicable">Not applicable</option>
                      <option value="deferred">Deferred</option>
                    </select>
                  </div>
                  <div className="workspace-actions">
                    <button className="button button-primary" disabled={isSaving} type="submit">
                      Save section
                    </button>
                  </div>
                </form>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
