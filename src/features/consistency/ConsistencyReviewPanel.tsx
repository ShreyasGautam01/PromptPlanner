import { useState } from 'react';
import {
  deferConsistencyFinding,
  resolveConsistencyFinding,
  type DomainCommandContext,
} from '../../domain/project/project.commands';
import type { ConsistencyFinding, ProjectBrief } from '../../domain/project/project.schema';

interface ConsistencyReviewPanelProps {
  project: ProjectBrief;
  isSaving: boolean;
  onSave: (nextProject: ProjectBrief) => Promise<boolean>;
}

function commandContext(): DomainCommandContext {
  return { actor: 'user', now: new Date().toISOString() };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The consistency review could not be saved. Please try again.';
}

function linkedEntityLabel(
  project: ProjectBrief,
  reference: ConsistencyFinding['entityRefs'][number],
) {
  if (reference.kind === 'requirement') {
    const requirement = project.requirements.find((item) => item.id === reference.id);
    return requirement ? 'Requirement: ' + requirement.text : 'Missing requirement';
  }

  const decision = project.decisions.find((item) => item.id === reference.id);
  return decision ? 'Decision: ' + decision.question : 'Missing decision';
}

export function ConsistencyReviewPanel({ project, isSaving, onSave }: ConsistencyReviewPanelProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyFindingId, setBusyFindingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const orderedFindings = [...project.consistencyFindings].sort((left, right) => {
    const severityOrder = { high: 3, medium: 2, low: 1 } as const;
    return (
      severityOrder[right.severity] - severityOrder[left.severity] ||
      left.title.localeCompare(right.title)
    );
  });
  const openCount = orderedFindings.filter((finding) => finding.status === 'open').length;
  const unresolvedCount = orderedFindings.filter(
    (finding) => finding.status === 'open' || finding.status === 'deferred',
  ).length;

  async function persistFindingChange(
    finding: ConsistencyFinding,
    command: () => ProjectBrief,
  ): Promise<void> {
    setErrorMessage(null);
    setBusyFindingId(finding.id);

    try {
      const nextProject = command();
      const saved = await onSave(nextProject);
      if (saved) {
        setDrafts((current) => {
          const next = { ...current };
          delete next[finding.id];
          return next;
        });
      } else {
        setErrorMessage(
          'The review status was not saved. The previous project revision remains intact; retry after resolving the storage error.',
        );
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyFindingId(null);
    }
  }

  function renderFinding(finding: ConsistencyFinding) {
    const isBusy = isSaving || busyFindingId === finding.id;
    const note = drafts[finding.id] ?? '';

    return (
      <article
        className="consistency-finding-card"
        id={'consistency-finding-' + finding.id}
        key={finding.id}
      >
        <div className="workspace-item-meta">
          <span className={'status-chip status-' + finding.status}>
            {finding.status.replace(/_/g, ' ')}
          </span>
          <span className={'consistency-severity consistency-severity-' + finding.severity}>
            {finding.severity} severity
          </span>
          <span className="provenance-chip">{finding.category.replace(/_/g, ' ')}</span>
        </div>

        <h3>{finding.title}</h3>
        <p className="consistency-explanation">{finding.explanation}</p>

        <div className="consistency-suggestion">
          <strong>Suggested next step — not applied automatically</strong>
          <p>{finding.suggestedResolution}</p>
        </div>

        <div className="consistency-linked-items">
          <span className="field-label">Affected project items</span>
          <ul>
            {finding.entityRefs.map((reference) => (
              <li key={reference.kind + ':' + reference.id}>
                <a href={'#' + reference.kind + '-' + reference.id}>
                  {linkedEntityLabel(project, reference)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        {finding.status === 'resolved' ? (
          <div className="consistency-review-note">
            <strong>Resolution recorded by you</strong>
            <p>{finding.reviewNote}</p>
          </div>
        ) : (
          <div className="consistency-review-actions">
            {finding.status === 'deferred' && (
              <div className="consistency-review-note">
                <strong>Deferred by you</strong>
                {finding.reviewNote && <p>{finding.reviewNote}</p>}
              </div>
            )}
            <label className="field-label" htmlFor={'consistency-note-' + finding.id}>
              {finding.status === 'deferred'
                ? 'Resolution note'
                : 'Resolution note or reason for deferral'}
            </label>
            <textarea
              id={'consistency-note-' + finding.id}
              disabled={isBusy}
              maxLength={3_000}
              onChange={(event) =>
                setDrafts((current) => ({ ...current, [finding.id]: event.target.value }))
              }
              placeholder="Describe the change you made, the choice you selected, or why this can wait…"
              rows={3}
              value={note}
            />
            <div className="workspace-actions">
              <button
                className="button button-small button-primary"
                disabled={isBusy || !note.trim()}
                onClick={() =>
                  void persistFindingChange(finding, () =>
                    resolveConsistencyFinding(project, finding.id, note, commandContext()),
                  )
                }
                type="button"
                aria-label={'Record resolution for: ' + finding.title}
              >
                Mark resolved
              </button>
              {finding.status === 'open' && (
                <button
                  className="button button-small button-quiet"
                  disabled={isBusy}
                  onClick={() =>
                    void persistFindingChange(finding, () =>
                      deferConsistencyFinding(
                        project,
                        finding.id,
                        note.trim() ? note : undefined,
                        commandContext(),
                      ),
                    )
                  }
                  type="button"
                  aria-label={'Defer finding: ' + finding.title}
                >
                  Defer
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <section
      className="workspace-panel consistency-review-panel"
      id="workspace-consistency"
      aria-labelledby="consistency-review-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Review contradictions</span>
          <h2 id="consistency-review-title">Consistency review</h2>
        </div>
        <span className="project-count">
          {unresolvedCount} unresolved · {openCount} open
        </span>
      </div>

      <p className="workspace-copy">
        The checker reports contradictions as suggestions. It never edits either side. Review the
        linked requirements or decisions, make any necessary changes yourself, then record the
        resolution or defer the finding.
      </p>

      {errorMessage && (
        <p className="export-feedback export-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}

      {orderedFindings.length === 0 ? (
        <div className="workspace-empty">
          <h3>No consistency findings saved</h3>
          <p>
            Run the optional consistency check in the Ollama panel. Its suggestions are previewed
            first and are added here only after you choose to save the report.
          </p>
        </div>
      ) : (
        <div className="consistency-finding-list">{orderedFindings.map(renderFinding)}</div>
      )}
    </section>
  );
}
