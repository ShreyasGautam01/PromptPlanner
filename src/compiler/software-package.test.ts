import { describe, expect, it } from 'vitest';
import { addUserRequirement } from '../domain/project/project.commands';
import { createProject } from '../domain/project/project.lifecycle';
import { parseProjectBrief, type ProjectBrief } from '../domain/project/project.schema';
import {
  compileSoftwareSpecificationPackage,
  createSoftwareSpecificationZip,
} from './software-package';

const baseTime = '2026-01-01T10:00:00.000Z';

function makeProject(): ProjectBrief {
  let project = createProject(
    {
      id: 'software-package-project',
      title: 'Local Study Planner',
      originalRequest: 'Build a local-first study planner.\nKeep personal data on this device.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: baseTime },
  );
  project = addUserRequirement(
    project,
    {
      id: 'requirement-local-data',
      text: 'All study data must remain on this device.',
      rationale: 'The first release must work without a backend.',
    },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );

  const proposed = {
    id: 'requirement-calendar-import',
    text: 'Consider importing calendar files.',
    provenance: 'ai_proposed' as const,
    status: 'proposed' as const,
    referenceIds: [],
    createdAt: '2026-01-01T10:02:00.000Z',
    updatedAt: '2026-01-01T10:02:00.000Z',
  };

  return parseProjectBrief({
    ...project,
    revision: project.revision + 1,
    updatedAt: '2026-01-01T10:03:00.000Z',
    sections: [
      {
        id: 'section-objective',
        key: 'objective',
        title: 'Objective',
        content: 'Help students organize revision sessions.',
        status: 'complete',
        order: 1,
      },
    ],
    requirements: [...project.requirements, proposed],
    decisions: [
      {
        id: 'decision-storage',
        question: 'Where should project data be stored?',
        context: 'The first release should not require a backend.',
        status: 'decided',
        options: [
          {
            id: 'storage-local',
            label: 'Local browser storage',
            description: 'Store each project in the current browser profile.',
            advantages: ['No account or server required.'],
            disadvantages: ['Data does not automatically sync between devices.'],
          },
          {
            id: 'storage-cloud',
            label: 'Cloud database',
            description: 'Store data in a remote database.',
            advantages: ['Enables cross-device access.'],
            disadvantages: ['Requires a hosted backend and account model.'],
          },
        ],
        selectedOptionId: 'storage-local',
        rationale: 'Preserve the local-first product constraint.',
        decidedAt: '2026-01-01T10:02:00.000Z',
        relatedRequirementIds: ['requirement-local-data'],
      },
    ],
  });
}

describe('compileSoftwareSpecificationPackage', () => {
  it('generates all five requested files plus the existing PROMPT.md handoff', () => {
    const project = makeProject();
    const result = compileSoftwareSpecificationPackage(project);

    expect(Object.keys(result.files)).toEqual([
      'PROMPT.md',
      'SPECIFICATION.md',
      'DECISIONS.md',
      'ACCEPTANCE.md',
      'TASKS.md',
      'brief.json',
    ]);
    expect(result.projectId).toBe(project.id);
    expect(result.projectRevision).toBe(project.revision);
    expect(JSON.parse(result.files['brief.json'])).toEqual(project);
  });

  it('keeps every document tied to the same project revision and canonical requirement IDs', () => {
    const project = makeProject();
    const result = compileSoftwareSpecificationPackage(project);
    const revisionLine = '> Source project revision: ' + project.revision;

    expect(result.files['PROMPT.md']).toContain('**Project revision:** ' + project.revision);
    for (const fileName of [
      'SPECIFICATION.md',
      'DECISIONS.md',
      'ACCEPTANCE.md',
      'TASKS.md',
    ] as const) {
      expect(result.files[fileName]).toContain(revisionLine);
    }

    expect(result.files['SPECIFICATION.md']).toContain('requirement-local-data');
    expect(result.files['SPECIFICATION.md']).toContain('requirement-calendar-import');
    expect(result.files['ACCEPTANCE.md']).toContain('AC-001');
    expect(result.files['ACCEPTANCE.md']).toContain('requirement\\-local\\-data');
    expect(result.files['TASKS.md']).toContain('TASK-001');
    expect(result.files['TASKS.md']).toContain('AC\\-001');
    expect(result.files['TASKS.md']).toContain('requirement\\-local\\-data');
    expect(result.files['DECISIONS.md']).toContain('decision-storage');
    expect(result.files['DECISIONS.md']).toContain('Local browser storage');
    expect(result.files['brief.json']).toContain('"revision": ' + project.revision);
  });

  it('keeps proposals visibly separate from accepted scope and does not claim draft checks are verified', () => {
    const result = compileSoftwareSpecificationPackage(makeProject());

    const specification = result.files['SPECIFICATION.md'];
    expect(specification).toContain('## Accepted requirements');
    expect(specification).toContain('## Requirements requiring review');
    expect(specification).toContain('AI\\-proposed');
    expect(specification).toContain('Consider importing calendar files\\.');

    const acceptance = result.files['ACCEPTANCE.md'];
    expect(acceptance).toContain('draft acceptance candidates');
    expect(acceptance).toContain('Not yet verified');
    expect(acceptance).toContain('Verification method');
    expect(acceptance).toContain('Not specified in the project snapshot\\.');
    expect(acceptance).not.toContain('[x]');
  });

  it('preserves deterministic output for the same canonical snapshot', () => {
    const project = makeProject();
    const first = compileSoftwareSpecificationPackage(project);
    const second = compileSoftwareSpecificationPackage(structuredClone(project));

    expect(second).toEqual(first);
  });

  it('escapes user text in generated Markdown rather than allowing it to add sections', () => {
    const project = makeProject();
    const injected = {
      ...project,
      requirements: project.requirements.map((item) =>
        item.id === 'requirement-local-data'
          ? { ...item, text: 'Data stays local.\n## Injected heading [not a real section]' }
          : item,
      ),
    };
    const result = compileSoftwareSpecificationPackage(injected);

    expect(result.files['SPECIFICATION.md']).toContain(
      '\\#\\# Injected heading \\[not a real section\\]',
    );
  });

  it('rejects invalid project input before emitting any files', () => {
    expect(() => compileSoftwareSpecificationPackage({ title: 'invalid' })).toThrow();
  });
});

describe('createSoftwareSpecificationZip', () => {
  it('creates a deterministic ZIP archive with all six source files intact', () => {
    const files = compileSoftwareSpecificationPackage(makeProject()).files;
    const first = createSoftwareSpecificationZip(files);
    const second = createSoftwareSpecificationZip(files);
    const readUint32 = (bytes: Uint8Array, offset: number) =>
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);

    expect(readUint32(first, 0)).toBe(0x04034b50);
    expect(readUint32(first, first.length - 22)).toBe(0x06054b50);
    expect(Array.from(first)).toEqual(Array.from(second));

    const decoder = new TextDecoder();
    let offset = 0;
    const extracted = new Map<string, string>();
    while (readUint32(first, offset) === 0x04034b50) {
      const dataView = new DataView(first.buffer, first.byteOffset + offset, first.length - offset);
      const fileNameLength = dataView.getUint16(26, true);
      const extraLength = dataView.getUint16(28, true);
      const contentLength = dataView.getUint32(18, true);
      const fileName = decoder.decode(first.slice(offset + 30, offset + 30 + fileNameLength));
      const contentStart = offset + 30 + fileNameLength + extraLength;
      extracted.set(
        fileName,
        decoder.decode(first.slice(contentStart, contentStart + contentLength)),
      );
      offset = contentStart + contentLength;
    }

    expect([...extracted.keys()]).toEqual([
      'PROMPT.md',
      'SPECIFICATION.md',
      'DECISIONS.md',
      'ACCEPTANCE.md',
      'TASKS.md',
      'brief.json',
    ]);
    for (const [fileName, content] of Object.entries(files)) {
      expect(extracted.get(fileName)).toBe(content);
    }
  });
});
