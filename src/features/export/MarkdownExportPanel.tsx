import { useMemo, useState } from 'react';
import type { ProjectBrief } from '../../domain/project/project.schema';
import type { NewProjectExportHistoryEntry } from '../../domain/project/project-history';
import { compilePromptMarkdown } from '../../compiler/prompt-markdown';

interface MarkdownExportPanelProps {
  project: ProjectBrief;
  onExported?: (record: NewProjectExportHistoryEntry) => Promise<void>;
}

function createMarkdownFileName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  return `${slug || 'promptplanner'}.md`;
}

function copyUsingDocumentCommand(value: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';

  document.body.append(textarea);
  textarea.select();

  try {
    return document.execCommand('copy');
  } finally {
    textarea.remove();
  }
}

export function MarkdownExportPanel({ project, onExported }: MarkdownExportPanelProps) {
  const markdown = useMemo(() => compilePromptMarkdown(project), [project]);
  const fileName = useMemo(() => createMarkdownFileName(project.title), [project.title]);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  async function recordExport(): Promise<void> {
    if (!onExported) return;
    try {
      await onExported({
        projectId: project.id,
        projectRevision: project.revision,
        format: 'prompt_markdown',
        fileName,
      });
      setHistoryError(null);
    } catch {
      setHistoryError(
        'The Markdown output was created, but its history entry could not be saved locally.',
      );
    }
  }

  async function handleCopy(): Promise<void> {
    setCopyMessage(null);
    setCopyError(null);

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(markdown);
          setCopyMessage('PROMPT.md copied to the clipboard.');
          void recordExport();
          return;
        } catch {
          // Clipboard permissions can be unavailable even in secure contexts.
          // Try the document command fallback before reporting failure.
        }
      }

      if (copyUsingDocumentCommand(markdown)) {
        setCopyMessage('PROMPT.md copied to the clipboard.');
        void recordExport();
        return;
      }

      setCopyError(
        'Clipboard access is unavailable. Open the preview, select its text, and copy it manually.',
      );
    } catch {
      setCopyError(
        'Clipboard access is unavailable. Open the preview, select its text, and copy it manually.',
      );
    }
  }

  function handleDownload(): void {
    setDownloadError(null);

    try {
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');

      anchor.href = objectUrl;
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      void recordExport();
    } catch {
      setDownloadError('The Markdown file could not be created in this browser.');
    }
  }

  return (
    <section
      className="workspace-panel markdown-export-panel"
      aria-labelledby="markdown-export-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Portable handoff</span>
          <h2 id="markdown-export-title">Export PROMPT.md</h2>
        </div>
        <span className="provenance-chip">Deterministic</span>
      </div>

      <p className="workspace-copy">
        Generate a Markdown handoff from this saved project. Accepted requirements and decided
        choices are separated from proposals, assumptions, and unresolved work.
      </p>

      <div className="workspace-actions markdown-export-actions">
        <button className="button button-primary" onClick={() => void handleCopy()} type="button">
          Copy Markdown
        </button>
        <button className="button button-quiet" onClick={handleDownload} type="button">
          Download .md
        </button>
      </div>

      {copyMessage && (
        <p className="export-feedback" role="status">
          {copyMessage}
        </p>
      )}
      {copyError && (
        <p className="export-feedback export-feedback-error" role="alert">
          {copyError}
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

      <details className="markdown-preview-details">
        <summary>Preview generated Markdown</summary>
        <pre className="markdown-preview">{markdown}</pre>
      </details>
    </section>
  );
}
