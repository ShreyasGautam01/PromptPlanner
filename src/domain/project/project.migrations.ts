import * as z from 'zod';
import { PROJECT_SCHEMA_VERSION, ProjectBriefSchema, type ProjectBrief } from './project.schema';

const SchemaVersionEnvelope = z
  .object({
    schemaVersion: z.number().int().nonnegative(),
  })
  .passthrough();

export class UnsupportedProjectSchemaVersionError extends Error {
  constructor(
    public readonly receivedVersion: number,
    public readonly currentVersion: number,
    message?: string,
  ) {
    super(
      message ??
        `Project schema version ${receivedVersion} is not supported; current version is ${currentVersion}.`,
    );
    this.name = 'UnsupportedProjectSchemaVersionError';
  }
}

/**
 * Explicit migration entry point for persisted/imported project data.
 *
 * Version 2 adds optional archive metadata. Version 3 adds persisted
 * consistency findings. Version 4 adds explicit agent-export intent to sections;
 * older sections default to no agent export.
 */
export function migrateProjectBrief(input: unknown): ProjectBrief {
  const envelope = SchemaVersionEnvelope.safeParse(input);

  if (!envelope.success) {
    throw new z.ZodError(envelope.error.issues);
  }

  const receivedVersion = envelope.data.schemaVersion;

  if (receivedVersion > PROJECT_SCHEMA_VERSION) {
    throw new UnsupportedProjectSchemaVersionError(
      receivedVersion,
      PROJECT_SCHEMA_VERSION,
      `Project schema version ${receivedVersion} is newer than the supported version ${PROJECT_SCHEMA_VERSION}. Update PromptPlanner before opening this project.`,
    );
  }

  if (receivedVersion >= 1 && receivedVersion <= 3) {
    return ProjectBriefSchema.parse({
      ...envelope.data,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      consistencyFindings:
        receivedVersion < 3 ? [] : envelope.data['consistencyFindings'],
    });
  }

  if (receivedVersion < PROJECT_SCHEMA_VERSION) {
    throw new UnsupportedProjectSchemaVersionError(
      receivedVersion,
      PROJECT_SCHEMA_VERSION,
      `No migration is registered from project schema version ${receivedVersion} to ${PROJECT_SCHEMA_VERSION}.`,
    );
  }

  return ProjectBriefSchema.parse(input);
}
