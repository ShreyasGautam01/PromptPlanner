import { useState } from 'react';
import type {
  ProjectHistoryRecord,
  ProjectRevisionHistoryEntry,
} from '../../domain/project/project-history';
import { compareProjectRevisionEntries } from '../../domain/project/project-history-comparison';

interface ProjectHistoryPanelProps {
  entries: ProjectHistoryRecord[];
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  onRetry: () => void;
  onRestoreAsCopy: (entry: ProjectRevisionHistoryEntry) => Promise<void>;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function exportFormatLabel(format: Extract<ProjectHistoryRecord, { kind: 'export' }>['format']) {
  switch (format) {
    case 'prompt_markdown':
      return 'PROMPT.md';
    case 'project_package':
      return 'Software package ZIP';
    case 'project_backup_json':
      return 'Project backup JSON';
    case 'agents_md':
      return 'AGENTS.md';
    case 'agent_skill':
      return 'Agent Skill';
  }
}

function RevisionPreview({ entry }: { entry: ProjectRevisionHistoryEntry }) {
  const project = entry.snapshot;

  return (
    <section
      className="revision-snapshot-preview"
      aria-label={'Revision ' + entry.revision + ' snapshot'}
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Read-only snapshot</span>
          <h4>{project.title}</h4>
        </div>
        <span className="provenance-chip">Revision {project.revision}</span>
      </div>
      <p className="workspace-hint">
        This is the saved state from {formatDate(entry.recordedAt)}. Inspecting it does not replace
        or change the current project.
      </p>
      <h5>Original request</h5>
      <pre className="revision-snapshot-request">{project.originalRequest}</pre>
      <div className="revision-snapshot-counts">
        <span>{project.sections.length} brief sections</span>
        <span>{project.requirements.length} requirements</span>
        <span>{project.questions.length} clarifications</span>
        <span>{project.decisions.length} decisions</span>
        <span>{project.assumptions.length} assumptions</span>
      </div>

      {project.sections.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Brief sections</h5>
          {project.sections
            .slice()
            .sort((left, right) => left.order - right.order)
            .map((section) => (
              <article key={section.id}>
                <strong>{section.title}</strong>
                <span>{section.status.replace(/_/g, ' ')}</span>
                {section.content && <p>{section.content}</p>}
              </article>
            ))}
        </div>
      )}

      {project.requirements.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Requirements</h5>
          {project.requirements.map((requirement) => (
            <article key={requirement.id}>
              <strong>{requirement.status.replace(/_/g, ' ')}</strong>
              <p>{requirement.text}</p>
            </article>
          ))}
        </div>
      )}

      {project.decisions.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Decisions</h5>
          {project.decisions.map((decision) => (
            <article key={decision.id}>
              <strong>{decision.status.replace(/_/g, ' ')}</strong>
              <p>{decision.question}</p>
              {decision.selectedOptionId && (
                <p>
                  Selected:{' '}
                  {decision.options.find((option) => option.id === decision.selectedOptionId)
                    ?.label ?? 'Selection not available'}
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {project.questions.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Clarifications</h5>
          {project.questions.map((question) => (
            <article key={question.id}>
              <strong>{question.status.replace(/_/g, ' ')}</strong>
              <p>{question.prompt}</p>
              {question.response?.text && <p>User response: {question.response.text}</p>}
              {question.response?.selectedOptionIds?.length ? (
                <p>
                  Selected:{' '}
                  {question.response.selectedOptionIds
                    .map((id) => question.options.find((option) => option.id === id)?.label)
                    .filter(Boolean)
                    .join(', ')}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {project.assumptions.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Assumptions</h5>
          {project.assumptions.map((assumption) => (
            <article key={assumption.id}>
              <strong>
                {assumption.status.replace(/_/g, ' ')} · {assumption.provenance}
              </strong>
              <p>{assumption.statement}</p>
              {assumption.rationale && <p>{assumption.rationale}</p>}
            </article>
          ))}
        </div>
      )}

      {project.consistencyFindings.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>Consistency findings</h5>
          {project.consistencyFindings.map((finding) => (
            <article key={finding.id}>
              <strong>
                {finding.status.replace(/_/g, ' ')} · {finding.severity}
              </strong>
              <p>{finding.title}</p>
              <p>{finding.explanation}</p>
            </article>
          ))}
        </div>
      )}

      {project.references.length > 0 && (
        <div className="revision-snapshot-list">
          <h5>References</h5>
          {project.references.map((reference) => (
            <article key={reference.id}>
              <strong>{reference.label}</strong>
              <p>
                {reference.kind === 'url'
                  ? reference.url
                  : reference.kind === 'file'
                    ? reference.fileName
                    : reference.note}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function shortenComparisonValue(value: string): string {
  return value.length > 180 ? value.slice(0, 180) + '…' : value;
}

function RevisionComparison({ revisions }: { revisions: ProjectRevisionHistoryEntry[] }) {
  const ordered = revisions.slice().sort((left, right) => left.revision - right.revision);
  const [fromRevisionSelection, setFromRevisionSelection] = useState<number | null>(null);
  const [toRevisionSelection, setToRevisionSelection] = useState<number | null>(null);
  const defaultFrom = ordered.length > 1 ? (ordered[ordered.length - 2]?.revision ?? null) : null;
  const defaultTo = ordered[ordered.length - 1]?.revision ?? null;
  const fromEntry =
    ordered.find((entry) => entry.revision === fromRevisionSelection) ??
    ordered.find((entry) => entry.revision === defaultFrom) ??
    null;
  const toEntry =
    ordered.find((entry) => entry.revision === toRevisionSelection) ??
    ordered.find((entry) => entry.revision === defaultTo) ??
    null;

  let comparison: ReturnType<typeof compareProjectRevisionEntries> | null = null;
  let comparisonError: string | null = null;
  if (fromEntry && toEntry) {
    try {
      comparison = compareProjectRevisionEntries(fromEntry, toEntry);
    } catch (error) {
      comparisonError =
        error instanceof Error ? error.message : 'These revisions cannot be compared.';
    }
  }

  return (
    <div className="revision-comparison">
      <div className="revision-history-group">
        <h3>Compare revisions</h3>
        <p className="workspace-empty-copy">
          Compare two saved snapshots. This is a read-only view; it does not restore or modify
          project data.
        </p>
        {ordered.length < 2 ? (
          <p className="workspace-hint">Save another project revision to compare changes.</p>
        ) : (
          <>
            <div className="revision-comparison-controls">
              <div className="form-field">
                <label className="field-label" htmlFor="history-compare-from">
                  Earlier revision
                </label>
                <select
                  id="history-compare-from"
                  onChange={(event) =>
                    setFromRevisionSelection(event.target.value ? Number(event.target.value) : null)
                  }
                  value={fromEntry ? String(fromEntry.revision) : ''}
                >
                  {ordered.map((entry) => (
                    <option key={entry.id} value={entry.revision}>
                      Revision {entry.revision} · {formatDate(entry.recordedAt)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="field-label" htmlFor="history-compare-to">
                  Later revision
                </label>
                <select
                  id="history-compare-to"
                  onChange={(event) =>
                    setToRevisionSelection(event.target.value ? Number(event.target.value) : null)
                  }
                  value={toEntry ? String(toEntry.revision) : ''}
                >
                  {ordered.map((entry) => (
                    <option key={entry.id} value={entry.revision}>
                      Revision {entry.revision} · {formatDate(entry.recordedAt)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {comparisonError && (
              <p className="workspace-hint" role="alert">
                {comparisonError}
              </p>
            )}
            {comparison && (
              <div className="revision-comparison-results" aria-live="polite">
                <div className="revision-comparison-heading">
                  <strong>
                    Revision {comparison.fromRevision} → Revision {comparison.toRevision}
                  </strong>
                  <div className="revision-history-fields">
                    <span>
                      {comparison.projectChanges.length} project field
                      {comparison.projectChanges.length === 1 ? '' : 's'} changed
                    </span>
                    <span>{comparison.counts.updated} records updated</span>
                    <span>{comparison.counts.added} records added</span>
                    <span>{comparison.counts.removed} records removed</span>
                  </div>
                </div>
                {!comparison.hasChanges ? (
                  <p className="workspace-hint">
                    No substantive project changes were found between these snapshots.
                  </p>
                ) : (
                  <>
                    {comparison.projectChanges.length > 0 && (
                      <div className="revision-comparison-group">
                        <h4>Project details</h4>
                        {comparison.projectChanges.map((change) => (
                          <article className="revision-comparison-change" key={change.field}>
                            <strong>{change.label}</strong>
                            <p>Earlier: {shortenComparisonValue(change.before)}</p>
                            <p>Later: {shortenComparisonValue(change.after)}</p>
                          </article>
                        ))}
                      </div>
                    )}
                    {comparison.entityChanges.length > 0 && (
                      <div className="revision-comparison-group">
                        <h4>Record changes</h4>
                        {comparison.entityChanges.map((change) => (
                          <article
                            className={
                              'revision-comparison-change revision-comparison-' + change.changeType
                            }
                            key={change.collection + ':' + change.entityId}
                          >
                            <div className="workspace-item-meta">
                              <strong>{change.collectionLabel}</strong>
                              <span className="provenance-chip">{change.changeType}</span>
                            </div>
                            <p>{shortenComparisonValue(change.label)}</p>
                            <span className="revision-comparison-fields">
                              {change.changedFields.join(' · ')}
                            </span>
                          </article>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function ProjectHistoryPanel({
  entries,
  isLoading,
  error,
  isSaving,
  onRetry,
  onRestoreAsCopy,
}: ProjectHistoryPanelProps) {
  const [previewRevision, setPreviewRevision] = useState<number | null>(null);
  const revisions = entries
    .filter((entry): entry is ProjectRevisionHistoryEntry => entry.kind === 'revision')
    .sort((left, right) => right.revision - left.revision);
  const exports = entries
    .filter(
      (entry): entry is Extract<ProjectHistoryRecord, { kind: 'export' }> =>
        entry.kind === 'export',
    )
    .sort((left, right) => Date.parse(right.generatedAt) - Date.parse(left.generatedAt));
  const selectedRevision = revisions.find((entry) => entry.revision === previewRevision) ?? null;

  return (
    <section
      className="workspace-panel project-history-panel"
      id="workspace-history"
      aria-labelledby="project-history-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Local audit trail</span>
          <h2 id="project-history-title">Revision history</h2>
        </div>
        <span className="project-count">{revisions.length + exports.length}</span>
      </div>
      <p className="workspace-copy">
        Saved project snapshots and compiled outputs are recorded locally in this browser. You can
        inspect a past snapshot or create a separate project copy; the current project is never
        replaced.
      </p>

      {!isLoading && <RevisionComparison revisions={revisions} />}

      {error && (
        <div className="workspace-hint" role="alert">
          <p>{error}</p>
          <button className="button button-small button-quiet" onClick={onRetry} type="button">
            Retry history
          </button>
        </div>
      )}

      {isLoading ? (
        <p className="workspace-hint" role="status">
          Loading project history…
        </p>
      ) : (
        <>
          <div className="revision-history-group">
            <h3>Project revisions</h3>
            {revisions.length === 0 ? (
              <p className="workspace-empty-copy">No saved project revisions are available.</p>
            ) : (
              <div className="workspace-card-list">
                {revisions.map((entry) => (
                  <article className="workspace-item revision-history-item" key={entry.id}>
                    <div className="workspace-item-meta">
                      <strong>Revision {entry.revision}</strong>
                      <span className="provenance-chip">{formatDate(entry.recordedAt)}</span>
                    </div>
                    <p>{entry.summary}</p>
                    <div className="revision-history-fields">
                      {entry.changedFields.map((field) => (
                        <span key={field}>{field.replace(/_/g, ' ')}</span>
                      ))}
                    </div>
                    <div className="workspace-actions">
                      <button
                        aria-expanded={previewRevision === entry.revision}
                        className="button button-small button-quiet"
                        onClick={() =>
                          setPreviewRevision((current) =>
                            current === entry.revision ? null : entry.revision,
                          )
                        }
                        type="button"
                      >
                        {previewRevision === entry.revision ? 'Hide snapshot' : 'Inspect snapshot'}
                      </button>
                      <button
                        aria-label={'Create a separate project from revision ' + entry.revision}
                        className="button button-small button-quiet"
                        disabled={isSaving}
                        onClick={() => void onRestoreAsCopy(entry)}
                        type="button"
                      >
                        Create copy from revision
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {selectedRevision && <RevisionPreview entry={selectedRevision} />}
          </div>

          <div className="revision-history-group">
            <h3>Compiled outputs</h3>
            {exports.length === 0 ? (
              <p className="workspace-empty-copy">No compiled outputs have been recorded yet.</p>
            ) : (
              <div className="workspace-card-list">
                {exports.map((entry) => (
                  <article className="workspace-item" key={entry.id}>
                    <div className="workspace-item-meta">
                      <strong>{exportFormatLabel(entry.format)}</strong>
                      <span className="provenance-chip">{formatDate(entry.generatedAt)}</span>
                    </div>
                    <p>Generated from project revision {entry.projectRevision}.</p>
                    {entry.fileName && <p className="workspace-hint">{entry.fileName}</p>}
                    {entry.sha256 && (
                      <p className="revision-history-hash">SHA-256: {entry.sha256}</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
