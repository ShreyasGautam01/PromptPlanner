import { useState } from 'react';
import type { ProjectBrief } from '../../domain/project/project.schema';
import type { NewProjectExportHistoryEntry } from '../../domain/project/project-history';

interface ProjectBackupPanelProps {
  project: ProjectBrief;
  onExported?: (record: NewProjectExportHistoryEntry) => Promise<void>;
}

function createBackupFileName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  return (slug || 'promptplanner') + '-backup.json';
}

export function ProjectBackupPanel({ project, onExported }: ProjectBackupPanelProps) {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  async function recordExport(fileName: string): Promise<void> {
    if (!onExported) return;
    try {
      await onExported({
        projectId: project.id,
        projectRevision: project.revision,
        format: 'project_backup_json',
        fileName,
      });
      setHistoryError(null);
    } catch {
      setHistoryError(
        'The project backup was created, but its history entry could not be saved locally.',
      );
    }
  }

  function handleDownload(): void {
    setDownloadError(null);
    setDownloadMessage(null);

    try {
      const backup = JSON.stringify(project, null, 2) + '\n';
      const blob = new Blob([backup], { type: 'application/json;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      const fileName = createBackupFileName(project.title);
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      setDownloadMessage(
        'Project backup download initiated from revision ' + project.revision + '.',
      );
      void recordExport(fileName);
    } catch {
      setDownloadError('The project backup could not be created in this browser.');
    }
  }

  return (
    <section
      className="workspace-panel project-backup-panel"
      aria-labelledby="project-backup-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Portable project data</span>
          <h2 id="project-backup-title">Project backup</h2>
        </div>
        <span className="provenance-chip">JSON · v{project.schemaVersion}</span>
      </div>
      <p className="workspace-copy">
        Download the complete structured project, including its requirements, decisions,
        clarifications, assumptions, references, and review state. This is a restorable backup,
        unlike the generated PROMPT.md handoff.
      </p>
      <div className="workspace-actions">
        <button className="button button-primary" onClick={handleDownload} type="button">
          Download project backup (.json)
        </button>
      </div>
      {downloadMessage && (
        <p className="export-feedback" role="status">
          {downloadMessage}
        </p>
      )}
      {downloadError && (
        <p className="export-feedback export-feedback-error" role="alert">
          {downloadError}
        </p>
      )}
      {historyError && (
        <p className="export-feedback export-feedback-error" role="alert">
          {historyError}
        </p>
      )}
    </section>
  );
}
