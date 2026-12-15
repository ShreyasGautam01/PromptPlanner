import { useState } from 'react';
import type {
  ProjectHistoryRecord,
  ProjectRevisionHistoryEntry,
} from '../../domain/project/project-history';

interface ProjectHistoryPanelProps {
  entries: ProjectHistoryRecord[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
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

export function ProjectHistoryPanel({
  entries,
  isLoading,
  error,
  onRetry,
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
        Saved project snapshots and compiled outputs are recorded locally in this browser. A
        historical snapshot is read-only; it does not replace your current project.
      </p>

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
