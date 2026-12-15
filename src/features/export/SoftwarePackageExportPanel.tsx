import { useMemo, useState } from 'react';
import type { ProjectBrief } from '../../domain/project/project.schema';
import type { NewProjectExportHistoryEntry } from '../../domain/project/project-history';
import {
  compileSoftwareSpecificationPackage,
  createSoftwareSpecificationZip,
} from '../../compiler/software-package';
import { compileAgentInstructionExports } from '../../compiler/agent-instruction-exports';

interface SoftwarePackageExportPanelProps {
  project: ProjectBrief;
  onExported?: (record: NewProjectExportHistoryEntry) => Promise<void>;
}

function createArchiveFileName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return (slug || 'promptplanner') + '-software-package.zip';
}

export function SoftwarePackageExportPanel({
  project,
  onExported,
}: SoftwarePackageExportPanelProps) {
  const compiled = useMemo(() => compileSoftwareSpecificationPackage(project), [project]);
  const agentExports = useMemo(() => compileAgentInstructionExports(project), [project]);
  const packageFiles = useMemo(
    () => ({ ...compiled.files, ...agentExports.files }),
    [compiled.files, agentExports.files],
  );
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  async function recordExport(fileName: string): Promise<void> {
    if (!onExported) return;
    try {
      await onExported({
        projectId: project.id,
        projectRevision: compiled.projectRevision,
        format: 'project_package',
        fileName,
      });
      setHistoryError(null);
    } catch {
      setHistoryError(
        'The software package was created, but its history entry could not be saved locally.',
      );
    }
  }

  function handleDownload(): void {
    setDownloadMessage(null);
    setDownloadError(null);

    try {
      const archive = createSoftwareSpecificationZip(packageFiles);
      const archiveBuffer = archive.slice().buffer as ArrayBuffer;
      const blob = new Blob([archiveBuffer], { type: 'application/zip' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      const fileName = createArchiveFileName(project.title);
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      setDownloadMessage(
        'Software package download initiated from project revision ' +
          compiled.projectRevision +
          '.',
      );
      void recordExport(fileName);
    } catch {
      setDownloadError('The software package could not be created in this browser.');
    }
  }

  return (
    <section
      className="workspace-panel software-package-export-panel"
      aria-labelledby="software-package-export-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Multi-file handoff</span>
          <h2 id="software-package-export-title">Software specification package</h2>
        </div>
        <span className="provenance-chip">Revision {compiled.projectRevision}</span>
      </div>

      <p className="workspace-copy">
        Generate planning documents, repository-specific instructions, reusable skills, and
        requirement-level task prompts from the same validated project snapshot. Optional agent
        files are included only when their source sections are explicitly designated and complete;
        the package does not call an AI model or change the project.
      </p>

      <div className="software-package-file-list" aria-label="Files included in package">
        {Object.entries(packageFiles).map(([fileName, content]) => (
          <div className="software-package-file" key={fileName}>
            <span>{fileName}</span>
            <span>{content.length.toLocaleString()} characters</span>
          </div>
        ))}
      </div>

      {agentExports.issues.length > 0 && (
        <div className="workspace-hint" role="status" aria-label="Agent export validation">
          <strong>Agent exports need attention</strong>
          <ul>
            {agentExports.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="workspace-actions software-package-actions">
        <button className="button button-primary" onClick={handleDownload} type="button">
          Download software package (.zip)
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

      <details className="software-package-preview">
        <summary>Preview all generated files</summary>
        {Object.entries(packageFiles).map(([fileName, content]) => (
          <details className="software-package-file-preview" key={fileName}>
            <summary>{fileName}</summary>
            <pre className="markdown-preview">{content}</pre>
          </details>
        ))}
      </details>
    </section>
  );
}
