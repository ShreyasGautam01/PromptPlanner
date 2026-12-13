import { describe, expect, it } from 'vitest';
import { PROJECT_SCHEMA_VERSION, ProjectBriefSchema, parseProjectBrief } from './project.schema';
import { migrateProjectBrief, UnsupportedProjectSchemaVersionError } from './project.migrations';

const timestamp = '2026-12-05T12:00:00.000Z';

function makeProject(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: 'project-1',
    title: 'PromptPlanner example',
    createdAt: timestamp,
    updatedAt: timestamp,
    revision: 1,
    workflowMode: 'deep_planning',
    taskCategory: 'software',
    originalRequest: '  Build a small personal finance app.\n',
    sections: [],
    requirements: [],
    questions: [],
    decisions: [],
    consistencyFindings: [],
    assumptions: [],
    references: [],
    exportHistory: [],
    ...overrides,
  };
}

function makeQuestion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'question-1',
    prompt: 'Which users should the application support?',
    whyItMatters: 'User roles influence authorization and the data model.',
    responseType: 'single_choice',
    status: 'open',
    priority: { impact: 5, uncertainty: 4, dependency: 5 },
    options: [
      { id: 'option-a', label: 'One user', tradeoffs: ['Simpler permissions'] },
      {
        id: 'option-b',
        label: 'Multiple users',
        tradeoffs: ['Requires account and access design'],
      },
    ],
    relatedRequirementIds: [],
    createdAt: timestamp,
    ...overrides,
  };
}

function makeDecision(overrides: Record<string, unknown> = {}) {
  return {
    id: 'decision-1',
    question: 'Which database should be used?',
    context: 'The application stores structured financial records.',
    status: 'pending',
    options: [
      {
        id: 'postgres',
        label: 'PostgreSQL',
        description: 'Relational database.',
        advantages: ['Transactions and relationships'],
        disadvantages: ['Requires a database service'],
      },
      {
        id: 'sqlite',
        label: 'SQLite',
        description: 'Embedded relational database.',
        advantages: ['Simple local setup'],
        disadvantages: ['Different deployment/concurrency profile'],
      },
    ],
    relatedRequirementIds: [],
    ...overrides,
  };
}

describe('ProjectBriefSchema', () => {
  it('accepts a valid minimal project', () => {
    expect(ProjectBriefSchema.safeParse(makeProject()).success).toBe(true);
  });

  it('defaults section agent-export intent to none when omitted', () => {
    const parsed = parseProjectBrief(
      makeProject({
        sections: [
          {
            id: 'section-1',
            key: 'overview',
            title: 'Overview',
            content: 'Ordinary project context.',
            status: 'complete',
            order: 0,
          },
        ],
      }),
    );

    expect(parsed.sections[0]?.agentExportTarget).toBe('none');
  });

  it('preserves the original request exactly, including whitespace and newlines', () => {
    const project = parseProjectBrief(makeProject());

    expect(project.originalRequest).toBe('  Build a small personal finance app.\n');
  });

  it('rejects blank original requests without normalizing non-blank input', () => {
    expect(ProjectBriefSchema.safeParse(makeProject({ originalRequest: '   \n ' })).success).toBe(
      false,
    );
  });

  it('rejects unsupported schema versions', () => {
    expect(
      ProjectBriefSchema.safeParse(makeProject({ schemaVersion: PROJECT_SCHEMA_VERSION + 1 }))
        .success,
    ).toBe(false);
  });

  it('rejects unknown root properties rather than silently stripping them', () => {
    expect(ProjectBriefSchema.safeParse(makeProject({ unexpected: true })).success).toBe(false);
  });

  it('rejects unknown nested properties rather than silently stripping them', () => {
    const project = makeProject({
      sections: [
        {
          id: 'section-1',
          key: 'objective',
          title: 'Objective',
          status: 'complete',
          order: 0,
          extra: 'not part of the schema',
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('rejects invalid timestamps', () => {
    expect(ProjectBriefSchema.safeParse(makeProject({ createdAt: 'not-a-date' })).success).toBe(
      false,
    );
  });

  it('accepts an optional archive timestamp on an archived project', () => {
    expect(
      ProjectBriefSchema.safeParse(makeProject({ archivedAt: '2026-12-05T12:01:00.000Z' })).success,
    ).toBe(true);
  });

  it('rejects an archive timestamp earlier than creation', () => {
    expect(
      ProjectBriefSchema.safeParse(makeProject({ archivedAt: '2026-12-04T12:00:00.000Z' })).success,
    ).toBe(false);
  });

  it('rejects an updated timestamp earlier than creation', () => {
    expect(
      ProjectBriefSchema.safeParse(makeProject({ updatedAt: '2026-12-04T12:00:00.000Z' })).success,
    ).toBe(false);
  });

  it('rejects duplicate IDs across project entities', () => {
    const project = makeProject({
      sections: [
        {
          id: 'same-id',
          key: 'objective',
          title: 'Objective',
          status: 'complete',
          order: 0,
        },
      ],
      requirements: [
        {
          id: 'same-id',
          text: 'Users can create a budget.',
          provenance: 'user',
          status: 'accepted',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('rejects a requirement that references a missing section', () => {
    const project = makeProject({
      requirements: [
        {
          id: 'requirement-1',
          text: 'Users can create a budget.',
          provenance: 'user',
          status: 'accepted',
          sectionId: 'missing-section',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('requires decision provenance to reference a decision', () => {
    const project = makeProject({
      requirements: [
        {
          id: 'requirement-1',
          text: 'Use PostgreSQL.',
          provenance: 'derived_from_decision',
          status: 'accepted',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('accepts a requirement with complete decision provenance', () => {
    const project = makeProject({
      decisions: [
        makeDecision({ status: 'decided', selectedOptionId: 'postgres', decidedAt: timestamp }),
      ],
      requirements: [
        {
          id: 'requirement-1',
          text: 'Use PostgreSQL.',
          provenance: 'derived_from_decision',
          status: 'accepted',
          decisionId: 'decision-1',
          referenceIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(true);
  });

  it('requires answered questions to contain a response', () => {
    expect(
      ProjectBriefSchema.safeParse(
        makeProject({ questions: [makeQuestion({ status: 'answered' })] }),
      ).success,
    ).toBe(false);
  });

  it('rejects responses on unanswered, skipped, or deferred questions', () => {
    const question = makeQuestion({
      status: 'skipped',
      response: { selectedOptionIds: ['option-a'], answeredAt: timestamp },
    });

    expect(ProjectBriefSchema.safeParse(makeProject({ questions: [question] })).success).toBe(
      false,
    );
  });

  it('rejects a question whose recommended option does not exist', () => {
    const question = makeQuestion({ recommendedOptionId: 'missing-option' });

    expect(ProjectBriefSchema.safeParse(makeProject({ questions: [question] })).success).toBe(
      false,
    );
  });

  it('rejects question responses that refer to options from another question', () => {
    const question = makeQuestion({
      status: 'answered',
      response: { selectedOptionIds: ['not-an-option'], answeredAt: timestamp },
    });

    expect(ProjectBriefSchema.safeParse(makeProject({ questions: [question] })).success).toBe(
      false,
    );
  });

  it('rejects multiple selections for a single-choice question', () => {
    const question = makeQuestion({
      status: 'answered',
      response: {
        selectedOptionIds: ['option-a', 'option-b'],
        answeredAt: timestamp,
      },
    });

    expect(ProjectBriefSchema.safeParse(makeProject({ questions: [question] })).success).toBe(
      false,
    );
  });

  it('requires free-text questions to use a text response and no selectable options', () => {
    const question = makeQuestion({
      responseType: 'free_text',
      options: [],
      status: 'answered',
      response: { text: 'Only individual users for now.', answeredAt: timestamp },
    });

    expect(ProjectBriefSchema.safeParse(makeProject({ questions: [question] })).success).toBe(true);
  });

  it('requires a decided decision to record a selection and timestamp', () => {
    expect(
      ProjectBriefSchema.safeParse(
        makeProject({ decisions: [makeDecision({ status: 'decided' })] }),
      ).success,
    ).toBe(false);
  });

  it('accepts a decided decision with a valid option and timestamp', () => {
    expect(
      ProjectBriefSchema.safeParse(
        makeProject({
          decisions: [
            makeDecision({
              status: 'decided',
              selectedOptionId: 'postgres',
              decidedAt: timestamp,
            }),
          ],
        }),
      ).success,
    ).toBe(true);
  });

  it('rejects a selected decision option that does not exist', () => {
    expect(
      ProjectBriefSchema.safeParse(
        makeProject({
          decisions: [
            makeDecision({
              status: 'decided',
              selectedOptionId: 'oracle',
              decidedAt: timestamp,
            }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it('rejects decisions that record both a listed option and custom selection', () => {
    expect(
      ProjectBriefSchema.safeParse(
        makeProject({
          decisions: [
            makeDecision({
              status: 'decided',
              selectedOptionId: 'postgres',
              customSelection: 'Something else',
              decidedAt: timestamp,
            }),
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it('keeps AI assumptions visibly unconfirmed until the user changes their status', () => {
    const project = makeProject({
      assumptions: [
        {
          id: 'assumption-1',
          statement: 'The first release is intended for individual users.',
          provenance: 'ai_proposed',
          status: 'unconfirmed',
          relatedRequirementIds: [],
          createdAt: timestamp,
        },
      ],
    });

    const parsed = parseProjectBrief(project);

    expect(parsed.assumptions[0]?.status).toBe('unconfirmed');
  });

  it('accepts HTTP and HTTPS references', () => {
    const project = makeProject({
      references: [
        {
          id: 'reference-1',
          kind: 'url',
          label: 'Product requirements',
          url: 'https://example.com/requirements',
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(true);
  });

  it('rejects non-HTTP URL schemes in references', () => {
    const project = makeProject({
      references: [
        {
          id: 'reference-1',
          kind: 'url',
          label: 'Untrusted local resource',
          url: 'javascript:alert(1)',
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('rejects references to missing source records', () => {
    const project = makeProject({
      requirements: [
        {
          id: 'requirement-1',
          text: 'Use the documented API.',
          provenance: 'user',
          status: 'accepted',
          referenceIds: ['missing-reference'],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(project).success).toBe(false);
  });

  it('validates export records and SHA-256 shape', () => {
    const valid = makeProject({
      exportHistory: [
        {
          id: 'export-1',
          format: 'prompt_markdown',
          generatedAt: timestamp,
          projectRevision: 1,
          sha256: 'a'.repeat(64),
        },
      ],
    });
    const invalid = makeProject({
      exportHistory: [
        {
          id: 'export-1',
          format: 'prompt_markdown',
          generatedAt: timestamp,
          projectRevision: 1,
          sha256: 'not-a-sha',
        },
      ],
    });

    expect(ProjectBriefSchema.safeParse(valid).success).toBe(true);
    expect(ProjectBriefSchema.safeParse(invalid).success).toBe(false);
  });
});

describe('migrateProjectBrief', () => {
  it('validates and returns the current schema version', () => {
    const input = makeProject();

    expect(migrateProjectBrief(input)).toEqual(input);
  });

  it('rejects input without a schema version', () => {
    const input: Record<string, unknown> = makeProject();
    delete input['schemaVersion'];

    expect(() => migrateProjectBrief(input)).toThrow();
  });

  it('migrates version-1 projects to the current schema without changing user content', () => {
    const legacy: Record<string, unknown> = makeProject({ schemaVersion: 1 });
    delete legacy['archivedAt'];
    delete legacy['consistencyFindings'];
    const migrated = migrateProjectBrief(legacy);

    expect(migrated.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(migrated.originalRequest).toBe(legacy['originalRequest']);
    expect(migrated.archivedAt).toBeUndefined();
    expect(migrated.consistencyFindings).toEqual([]);
  });

  it('rejects versions older than the registered migration path', () => {
    expect(() => migrateProjectBrief(makeProject({ schemaVersion: 0 }))).toThrow(
      UnsupportedProjectSchemaVersionError,
    );
  });

  it('rejects newer versions with an actionable error', () => {
    try {
      migrateProjectBrief(makeProject({ schemaVersion: PROJECT_SCHEMA_VERSION + 1 }));
      throw new Error('Expected migration to reject a newer schema version.');
    } catch (error) {
      expect(error).toBeInstanceOf(UnsupportedProjectSchemaVersionError);
      expect((error as UnsupportedProjectSchemaVersionError).receivedVersion).toBe(
        PROJECT_SCHEMA_VERSION + 1,
      );
      expect((error as Error).message).toMatch(/Update PromptPlanner/);
    }
  });

  it('migrates version-3 projects and defaults existing sections to no agent export', () => {
    const legacy: Record<string, unknown> = makeProject({
      schemaVersion: 3,
      sections: [
        {
          id: 'section-legacy',
          key: 'legacy-context',
          title: 'Legacy context',
          content: 'Preserve this existing text.',
          status: 'complete',
          order: 0,
        },
      ],
      consistencyFindings: [],
    });
    const migrated = migrateProjectBrief(legacy);

    expect(migrated.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(migrated.sections[0]?.content).toBe('Preserve this existing text.');
    expect(migrated.sections[0]?.agentExportTarget).toBe('none');
    expect(migrated.consistencyFindings).toEqual([]);
  });

  it('migrates version-2 projects with archive metadata and initializes consistency findings', () => {
    const legacy: Record<string, unknown> = makeProject({
      schemaVersion: 2,
      archivedAt: timestamp,
    });
    delete legacy['consistencyFindings'];
    const migrated = migrateProjectBrief(legacy);

    expect(migrated.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(migrated.archivedAt).toBe(timestamp);
    expect(migrated.consistencyFindings).toEqual([]);
  });

  it('validates finding categories, review notes, and links to real project entities', () => {
    const validFinding = {
      id: 'finding-schema-test',
      fingerprint: '0123456789abcdef',
      category: 'requirement_conflict',
      severity: 'high',
      title: 'Two requirements conflict',
      explanation: 'The requirements cannot both hold.',
      suggestedResolution: 'Clarify the intended behavior.',
      entityRefs: [
        { kind: 'requirement', id: 'requirement-a' },
        { kind: 'requirement', id: 'requirement-b' },
      ],
      status: 'open',
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const requirements = [
      {
        id: 'requirement-a',
        text: 'Data must stay local.',
        provenance: 'user',
        status: 'accepted',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: 'requirement-b',
        text: 'Data must sync to cloud.',
        provenance: 'user',
        status: 'accepted',
        referenceIds: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ];
    const project = makeProject({ requirements, consistencyFindings: [validFinding] });
    expect(ProjectBriefSchema.safeParse(project).success).toBe(true);
    expect(
      ProjectBriefSchema.safeParse({
        ...project,
        consistencyFindings: [
          {
            ...validFinding,
            entityRefs: [
              { kind: 'requirement', id: 'requirement-a' },
              { kind: 'requirement', id: 'missing-requirement' },
            ],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      ProjectBriefSchema.safeParse({
        ...project,
        consistencyFindings: [{ ...validFinding, status: 'resolved' }],
      }).success,
    ).toBe(false);
  });
});
