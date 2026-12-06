import { describe, expect, it } from 'vitest';
import {
  addAiConsistencyFindings,
  addUserRequirement,
  deferConsistencyFinding,
  resolveConsistencyFinding,
} from './project.commands';
import { createProject } from './project.lifecycle';
import type { ProjectBrief } from './project.schema';

const baseTime = '2026-01-01T10:00:00.000Z';

function makeProject(): ProjectBrief {
  let project = createProject(
    {
      id: 'consistency-domain-project',
      originalRequest: 'Keep all study data local and private.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: baseTime },
  );
  project = addUserRequirement(
    project,
    { id: 'local-requirement', text: 'Study data must remain on this device.' },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );
  return addUserRequirement(
    project,
    { id: 'cloud-requirement', text: 'Study data must synchronize to the cloud.' },
    { actor: 'user', now: '2026-01-01T10:02:00.000Z' },
  );
}

const input = (id: string, fingerprint = '0123456789abcdef') => ({
  id,
  fingerprint,
  category: 'requirement_conflict' as const,
  severity: 'high' as const,
  title: 'Storage location is contradictory',
  explanation: 'The two requirements cannot both hold for the same data.',
  suggestedResolution: 'Clarify whether the product is local-only or synchronized.',
  entityRefs: [
    { kind: 'requirement' as const, id: 'local-requirement' },
    { kind: 'requirement' as const, id: 'cloud-requirement' },
  ],
});

describe('consistency finding domain commands', () => {
  it('saves AI findings as open review items in one immutable project revision', () => {
    const project = makeProject();
    const next = addAiConsistencyFindings(
      project,
      { findings: [input('finding-storage')] },
      { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
    );

    expect(next.revision).toBe(project.revision + 1);
    expect(next.consistencyFindings).toEqual([
      expect.objectContaining({
        ...input('finding-storage'),
        status: 'open',
        createdAt: '2026-01-01T10:03:00.000Z',
        updatedAt: '2026-01-01T10:03:00.000Z',
      }),
    ]);
    expect(project.consistencyFindings).toEqual([]);
    expect(project.originalRequest).toBe(next.originalRequest);
  });

  it('allows only the AI generation boundary to add findings', () => {
    expect(() =>
      addAiConsistencyFindings(
        makeProject(),
        { findings: [input('finding-storage')] },
        { actor: 'user', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrowError(/requires actor "ai"/);
  });

  it('rejects empty, oversized, duplicate, or already-persisted report batches', () => {
    const project = makeProject();
    expect(() =>
      addAiConsistencyFindings(
        project,
        { findings: [] },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
    expect(() =>
      addAiConsistencyFindings(
        project,
        {
          findings: Array.from({ length: 21 }, (_, index) =>
            input('finding-' + index, index.toString(16).padStart(16, '0')),
          ),
        },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
    expect(() =>
      addAiConsistencyFindings(
        project,
        { findings: [input('finding-a'), input('finding-b')] },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
    const saved = addAiConsistencyFindings(
      project,
      { findings: [input('finding-saved')] },
      { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
    );
    expect(() =>
      addAiConsistencyFindings(
        saved,
        { findings: [input('finding-repeat')] },
        { actor: 'ai', now: '2026-01-01T10:04:00.000Z' },
      ),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));
  });

  it('rejects references to unknown entities and category/reference mismatches', () => {
    expect(() =>
      addAiConsistencyFindings(
        makeProject(),
        {
          findings: [
            {
              ...input('finding-unknown'),
              entityRefs: [
                { kind: 'requirement', id: 'local-requirement' },
                { kind: 'requirement', id: 'missing-requirement' },
              ],
            },
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrow();
    expect(() =>
      addAiConsistencyFindings(
        makeProject(),
        {
          findings: [
            {
              ...input('finding-category'),
              category: 'decision_conflict',
            },
          ],
        },
        { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
      ),
    ).toThrow();
  });

  it('requires a resolution note and persists the user resolution', () => {
    const project = addAiConsistencyFindings(
      makeProject(),
      { findings: [input('finding-resolve')] },
      { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
    );
    expect(() =>
      resolveConsistencyFinding(project, 'finding-resolve', '   ', {
        actor: 'user',
        now: '2026-01-01T10:04:00.000Z',
      }),
    ).toThrowError(expect.objectContaining({ code: 'invalid_transition' }));

    const resolved = resolveConsistencyFinding(
      project,
      'finding-resolve',
      'The cloud-sync requirement was revised to make synchronization optional.',
      { actor: 'user', now: '2026-01-01T10:04:00.000Z' },
    );
    expect(resolved.consistencyFindings[0]).toEqual(
      expect.objectContaining({
        status: 'resolved',
        reviewNote: 'The cloud-sync requirement was revised to make synchronization optional.',
        updatedAt: '2026-01-01T10:04:00.000Z',
      }),
    );
    expect(project.consistencyFindings[0]?.status).toBe('open');
  });

  it('lets the user defer an open finding with an optional note', () => {
    const project = addAiConsistencyFindings(
      makeProject(),
      { findings: [input('finding-defer')] },
      { actor: 'ai', now: '2026-01-01T10:03:00.000Z' },
    );
    const deferred = deferConsistencyFinding(
      project,
      'finding-defer',
      'Revisit after the offline prototype.',
      { actor: 'user', now: '2026-01-01T10:04:00.000Z' },
    );
    expect(deferred.consistencyFindings[0]).toEqual(
      expect.objectContaining({
        status: 'deferred',
        reviewNote: 'Revisit after the offline prototype.',
      }),
    );
  });
});
