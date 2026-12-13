import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
import { parseProjectBrief } from '../../domain/project/project.schema';
import { SoftwarePackageExportPanel } from './SoftwarePackageExportPanel';

function makeProject() {
  return createProject(
    {
      id: 'software-package-panel-project',
      title: 'Project / Documentation Planner',
      originalRequest: 'Build a software project planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: '2026-01-01T10:00:00.000Z' },
  );
}

describe('SoftwarePackageExportPanel', () => {
  it('shows optional repository instructions, skills, and task prompts only when source data is eligible', () => {
    const base = makeProject();
    const project = parseProjectBrief({
      ...base,
      sections: [
        {
          id: 'section-repository-guidance',
          key: 'repository-guidance',
          title: 'Repository guidance',
          description: 'Project-specific coding constraints.',
          content: 'Run the focused tests before the full suite.',
          status: 'complete',
          agentExportTarget: 'repository_instructions',
          order: 0,
        },
        {
          id: 'section-review-workflow',
          key: 'review-workflow',
          title: 'Review workflow',
          description:
            'Review a pull request and identify correctness risks. Use when asked to review code changes.',
          content:
            '1. Read the diff.\\n2. Trace changed behavior.\\n3. Report actionable findings.',
          status: 'complete',
          agentExportTarget: 'agent_skill',
          order: 1,
        },
      ],
      requirements: [
        {
          id: 'requirement-task-prompt',
          text: 'The workspace must preserve local project data.',
          provenance: 'user',
          status: 'accepted',
          referenceIds: [],
          createdAt: base.createdAt,
          updatedAt: base.updatedAt,
        },
      ],
    });

    render(<SoftwarePackageExportPanel project={project} />);
    const fileList = within(screen.getByLabelText('Files included in package'));
    expect(fileList.getByText('AGENTS.md')).toBeInTheDocument();
    expect(fileList.getByText('skills/review-workflow/SKILL.md')).toBeInTheDocument();
    expect(
      fileList.getByText('tasks/AC-001-the-workspace-must-preserve-local-project-data.md'),
    ).toBeInTheDocument();
  });

  it('previews the package contents and downloads one revision-consistent ZIP archive', async () => {
    const previousCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const previousRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const createObjectURL = vi.fn((blob: Blob) => {
      expect(blob.type).toBe('application/zip');
      expect(blob.size).toBeGreaterThan(100);
      return 'blob:software-package-test';
    });
    const revokeObjectURL = vi.fn();
    const downloadedFiles: string[] = [];
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFiles.push(this.download);
    });

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });

    try {
      render(<SoftwarePackageExportPanel project={makeProject()} />);
      expect(
        screen.getByRole('heading', { name: 'Software specification package' }),
      ).toBeInTheDocument();
      const fileList = within(screen.getByLabelText('Files included in package'));
      expect(fileList.getByText('SPECIFICATION.md')).toBeInTheDocument();
      expect(fileList.getByText('DECISIONS.md')).toBeInTheDocument();
      expect(fileList.getByText('ACCEPTANCE.md')).toBeInTheDocument();
      expect(fileList.getByText('TASKS.md')).toBeInTheDocument();
      expect(fileList.getByText('brief.json')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Download software package (.zip)' }));

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(downloadedFiles).toEqual(['project-documentation-planner-software-package.zip']);
      expect(await screen.findByRole('status')).toHaveTextContent('project revision 1');
      await waitFor(() =>
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:software-package-test'),
      );
    } finally {
      anchorClick.mockRestore();
      if (previousCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', previousCreateObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL');
      }
      if (previousRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', previousRevokeObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'revokeObjectURL');
      }
    }
  });
});
