import { describe, expect, it } from 'vitest';
import { addUserRequirement } from '../../domain/project/project.commands';
import { createProject } from '../../domain/project/project.lifecycle';
import type { ModelProvider, ModelRequest, ModelResult } from '../ports/model-provider';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import {
  checkConsistency,
  CONSISTENCY_CHECK_OPERATION,
  CONSISTENCY_CHECK_OPERATION_VERSION,
  createConsistencyFingerprint,
} from './check-consistency';
import { parseProjectBrief, type ProjectBrief } from '../../domain/project/project.schema';

const timestamp = '2026-01-01T10:00:00.000Z';
const requirementA = 'consistency-requirement-a';
const requirementB = 'consistency-requirement-b';
const requirementC = 'consistency-requirement-c';

function makeProject(): ProjectBrief {
  let project = createProject(
    {
      id: 'consistency-test-project',
      originalRequest: 'Build an offline study planner with local-only data.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );
  project = addUserRequirement(
    project,
    { id: requirementA, text: 'All study data must remain on this device.' },
    { actor: 'user', now: '2026-01-01T10:01:00.000Z' },
  );
  project = addUserRequirement(
    project,
    { id: requirementB, text: 'All study data must synchronize to the cloud.' },
    { actor: 'user', now: '2026-01-01T10:02:00.000Z' },
  );
  return addUserRequirement(
    project,
    { id: requirementC, text: 'Offline mode must work without network access.' },
    { actor: 'user', now: '2026-01-01T10:03:00.000Z' },
  );
}

const conflictingRequirements = {
  category: 'requirement_conflict',
  severity: 'high',
  title: 'Storage location is contradictory',
  explanation:
    'One accepted requirement restricts data to the current device, while another requires cloud synchronization.',
  suggestedResolution:
    'Clarify whether the first release is strictly local-only or whether synchronization is permitted.',
  entityRefs: [
    { kind: 'requirement', id: requirementA },
    { kind: 'requirement', id: requirementB },
  ],
} as const;

function requestRecorder(output: unknown) {
  const requests: ModelRequest<unknown>[] = [];
  const provider: ModelProvider = {
    id: 'test-consistency-provider',
    capabilities: { structuredOutput: true, streaming: false },
    async generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
      requests.push(request as ModelRequest<unknown>);
      return {
        output: output as TOutput,
        providerId: 'test-consistency-provider',
        model: request.model ?? 'test-model',
        finishReason: 'stop',
      };
    },
  };
  return { provider, requests };
}

describe('checkConsistency', () => {
  it('builds a scoped context and sends a versioned read-only operation', async () => {
    const project = makeProject();
    const { provider, requests } = requestRecorder({ findings: [] });
    await checkConsistency({ provider, project, model: 'local-model' });

    expect(requests[0]?.operation).toBe(CONSISTENCY_CHECK_OPERATION);
    expect(requests[0]?.operationVersion).toBe(CONSISTENCY_CHECK_OPERATION_VERSION);
    expect(requests[0]?.input).toEqual(
      expect.objectContaining({
        originalRequest: project.originalRequest,
        requirements: expect.arrayContaining([
          expect.objectContaining({ id: requirementA, status: 'accepted' }),
        ]),
      }),
    );
    expect(requests[0]?.input).not.toHaveProperty('id');
    expect(requests[0]?.input).not.toHaveProperty('revision');
    expect(requests[0]?.input).not.toHaveProperty('references');
    expect(project.consistencyFindings).toEqual([]);
  });

  it('validates linked IDs, computes stable fingerprints, and prioritizes severity', async () => {
    const project = makeProject();
    const findings = [
      { ...conflictingRequirements, severity: 'low', title: 'Minor contradiction' },
      {
        ...conflictingRequirements,
        severity: 'high',
        title: 'Important contradiction',
        entityRefs: [
          { kind: 'requirement', id: requirementA },
          { kind: 'requirement', id: requirementC },
        ],
      },
      {
        ...conflictingRequirements,
        severity: 'medium',
        title: 'Moderate contradiction',
        entityRefs: [
          { kind: 'requirement', id: requirementB },
          { kind: 'requirement', id: requirementC },
        ],
      },
    ];
    const provider = new FakeModelProvider({ respond: () => ({ findings }) });
    const result = await checkConsistency({ provider, project, model: 'test-model' });

    expect(result.findings.map((item) => item.severity)).toEqual(['high', 'medium', 'low']);
    expect(result.findings[0]?.fingerprint).toMatch(/^[a-f0-9]{16}$/);
    expect(
      createConsistencyFingerprint(project, 'requirement_conflict', [
        { kind: 'requirement', id: requirementA },
        { kind: 'requirement', id: requirementC },
      ]),
    ).toBe(result.findings[0]?.fingerprint);
  });

  it('rejects references to unknown project entities', async () => {
    const project = makeProject();
    const provider = new FakeModelProvider({
      respond: () => ({
        findings: [
          {
            ...conflictingRequirements,
            entityRefs: [
              { kind: 'requirement', id: requirementA },
              { kind: 'requirement', id: 'not-in-this-project' },
            ],
          },
        ],
      }),
    });

    await expect(
      checkConsistency({ provider, project, model: 'test-model' }),
    ).rejects.toMatchObject({
      code: 'invalid_response',
    });
    expect(project.consistencyFindings).toEqual([]);
  });

  it('rejects category/link mismatches and truncated output', async () => {
    const project = makeProject();
    const mismatch = new FakeModelProvider({
      respond: () => ({
        findings: [
          {
            ...conflictingRequirements,
            category: 'decision_conflict',
          },
        ],
      }),
    });
    await expect(
      checkConsistency({ provider: mismatch, project, model: 'test-model' }),
    ).rejects.toMatchObject({
      code: 'invalid_response',
    });

    const truncated: ModelProvider = {
      id: 'truncated',
      capabilities: { structuredOutput: true, streaming: false },
      async generate<TInput, TOutput>(
        request: ModelRequest<TInput>,
      ): Promise<ModelResult<TOutput>> {
        void request;
        return {
          output: { findings: [] } as TOutput,
          providerId: 'truncated',
          model: 'test',
          finishReason: 'length',
        };
      },
    };
    await expect(
      checkConsistency({ provider: truncated, project, model: 'test-model' }),
    ).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('removes a finding already saved to the project', async () => {
    const project = makeProject();
    const fingerprint = createConsistencyFingerprint(project, 'requirement_conflict', [
      ...conflictingRequirements.entityRefs,
    ]);
    const withReview: ProjectBrief = {
      ...project,
      consistencyFindings: [
        {
          id: 'saved-consistency-finding',
          fingerprint,
          ...conflictingRequirements,
          entityRefs: [...conflictingRequirements.entityRefs],
          status: 'resolved',
          reviewNote: 'The second requirement was revised to keep data local.',
          createdAt: '2026-01-01T10:03:00.000Z',
          updatedAt: '2026-01-01T10:04:00.000Z',
        },
      ],
    };
    const provider = new FakeModelProvider({
      respond: () => ({ findings: [conflictingRequirements] }),
    });
    const result = await checkConsistency({ provider, project: withReview, model: 'test-model' });
    expect(result.findings).toEqual([]);
    expect(result.duplicatesRemoved).toBe(1);
  });

  it('returns no findings for a clean report and never mutates the input snapshot', async () => {
    const project = makeProject();
    const snapshot = structuredClone(project);
    const provider = new FakeModelProvider({ respond: () => ({ findings: [] }) });
    const result = await checkConsistency({ provider, project, model: 'test-model' });
    expect(result).toEqual({ findings: [], duplicatesRemoved: 0 });
    expect(project).toEqual(snapshot);
  });

  it('rejects contradictions linked to requirements that have not been accepted', async () => {
    const project = makeProject();
    const unresolvedProject = {
      ...project,
      requirements: project.requirements.map((item) =>
        item.id === requirementC ? { ...item, status: 'proposed' as const } : item,
      ),
    };
    const provider = new FakeModelProvider({
      respond: () => ({
        findings: [
          {
            ...conflictingRequirements,
            entityRefs: [
              { kind: 'requirement', id: requirementA },
              { kind: 'requirement', id: requirementC },
            ],
          },
        ],
      }),
    });

    await expect(
      checkConsistency({
        provider,
        project: unresolvedProject,
        model: 'test-model',
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('detects a contradiction linked to two decided decisions', async () => {
    const base = makeProject();
    const decisionProject = parseProjectBrief({
      ...base,
      revision: base.revision + 1,
      updatedAt: '2026-01-01T10:05:00.000Z',
      decisions: [
        {
          id: 'decision-offline',
          question: 'How should the planner behave without a network?',
          context: 'Offline operation is a core product constraint.',
          status: 'decided',
          options: [
            {
              id: 'offline-required',
              label: 'Must work offline',
              description: 'Core planning features remain usable without a network.',
              advantages: ['Works during network outages.'],
              disadvantages: ['Some features cannot rely on cloud services.'],
            },
            {
              id: 'offline-optional',
              label: 'Network required',
              description: 'A network connection is required for core planning.',
              advantages: ['Simpler centralized state.'],
              disadvantages: ['Cannot be used offline.'],
            },
          ],
          selectedOptionId: 'offline-required',
          decidedAt: '2026-01-01T10:04:00.000Z',
          relatedRequirementIds: [],
        },
        {
          id: 'decision-storage',
          question: 'Where must all planner data reside?',
          context: 'Storage location determines privacy and synchronization.',
          status: 'decided',
          options: [
            {
              id: 'storage-local',
              label: 'Only on this device',
              description: 'The first release stores user data locally.',
              advantages: ['Data remains on this device.'],
              disadvantages: ['No automatic device synchronization.'],
            },
            {
              id: 'storage-cloud',
              label: 'Cloud service',
              description: 'All user data must be stored remotely.',
              advantages: ['Enables cross-device access.'],
              disadvantages: ['Requires network access.'],
            },
          ],
          selectedOptionId: 'storage-cloud',
          decidedAt: '2026-01-01T10:05:00.000Z',
          relatedRequirementIds: [],
        },
      ],
    });
    const provider = new FakeModelProvider({
      respond: () => ({
        findings: [
          {
            category: 'decision_conflict',
            severity: 'high',
            title: 'Offline requirement conflicts with mandatory cloud storage',
            explanation:
              'The selected offline decision requires core functionality without a network, while the selected storage decision requires all data to reside remotely.',
            suggestedResolution:
              'Clarify whether local storage is permitted or whether offline behavior should be reduced.',
            entityRefs: [
              { kind: 'decision', id: 'decision-offline' },
              { kind: 'decision', id: 'decision-storage' },
            ],
          },
        ],
      }),
    });

    const result = await checkConsistency({
      provider,
      project: decisionProject,
      model: 'test-model',
    });

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toEqual(
      expect.objectContaining({
        category: 'decision_conflict',
        severity: 'high',
        entityRefs: [
          { kind: 'decision', id: 'decision-offline' },
          { kind: 'decision', id: 'decision-storage' },
        ],
      }),
    );
  });
});
