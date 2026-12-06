import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../../domain/project/project.lifecycle';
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
