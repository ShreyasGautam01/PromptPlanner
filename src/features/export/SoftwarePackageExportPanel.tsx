import { useMemo, useState } from 'react';
import type { ProjectBrief } from '../../domain/project/project.schema';
import {
  compileSoftwareSpecificationPackage,
  createSoftwareSpecificationZip,
} from '../../compiler/software-package';

interface SoftwarePackageExportPanelProps {
  project: ProjectBrief;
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

export function SoftwarePackageExportPanel({ project }: SoftwarePackageExportPanelProps) {
  const compiled = useMemo(
    () => compileSoftwareSpecificationPackage(project),
    [project],
  );
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  function handleDownload(): void {
    setDownloadMessage(null);
    setDownloadError(null);

    try {
      const archive = createSoftwareSpecificationZip(compiled.files);
      const archiveBuffer = archive.slice().buffer as ArrayBuffer;
      const blob = new Blob([archiveBuffer], { type: 'application/zip' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = createArchiveFileName(project.title);
      anchor.style.display = 'none';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      setDownloadMessage(
        'Software package downloaded from project revision ' + compiled.projectRevision + '.',
      );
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
        Generate the planning documents and canonical project data together. Every file below is
        compiled from the same validated project snapshot; the package does not call an AI model
        or change the project.
      </p>

      <div className="software-package-file-list" aria-label="Files included in package">
        {Object.entries(compiled.files).map(([fileName, content]) => (
          <div className="software-package-file" key={fileName}>
            <span>{fileName}</span>
            <span>{content.length.toLocaleString()} characters</span>
          </div>
        ))}
      </div>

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

      <details className="software-package-preview">
        <summary>Preview all generated files</summary>
        {Object.entries(compiled.files).map(([fileName, content]) => (
          <details className="software-package-file-preview" key={fileName}>
            <summary>{fileName}</summary>
            <pre className="markdown-preview">{content}</pre>
          </details>
        ))}
      </details>
    </section>
  );
}
