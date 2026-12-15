# ProjectBrief domain model

- **Schema version:** 4
- **Status:** Initial implementation
- **Implementation:** `src/domain/project/project.schema.ts`

## Purpose

`ProjectBrief` is the canonical, provider-independent representation of a PromptPlanner project. It is persisted as JSON and later compiled into Markdown or agent-specific exports.

Do not use generated Markdown as the application's internal source of truth.

## Top-level shape

| Field | Meaning |
|---|---|
| `schemaVersion` | Persisted data format version; currently `3` |
| `id` | Stable project identifier |
| `title` | User-visible project title |
| `createdAt`, `updatedAt` | ISO 8601 UTC timestamps |
| `archivedAt` | Optional ISO 8601 timestamp; absent for active projects |
| `revision` | Monotonically increasing project revision |
| `workflowMode` | Quick refinement or deep planning |
| `taskCategory` | General task category |
| `originalRequest` | Exact, immutable initial user input |
| `summary` | Optional project-level interpretation |
| `sections` | Ordered specification sections, each with an explicit agent-export purpose (`none`, `repository_instructions`, or `agent_skill`) |
| `requirements` | Explicit or proposed statements of scope |
| `questions` | Clarifications presented to the user |
| `decisions` | Alternatives and user-selected outcomes |
| `consistencyFindings` | Contradiction findings linked to requirements and decisions, with user review status |
| `assumptions` | Inferences that may need user confirmation |
| `references` | URL, file metadata, or user-provided notes |
| `exportHistory` | Record of generated artifacts |

Every array is present in a normalized project, even when empty. Unknown properties are rejected. This makes schema drift visible instead of silently dropping fields.

## Provenance and status

### Requirement provenance

- `user`: explicitly stated by the user.
- `ai_proposed`: suggested by a model and awaiting review or later user disposition.
- `derived_from_decision`: created as a consequence of a recorded decision; must reference that decision.

### Requirement status

- `proposed`: not yet approved.
- `accepted`: approved for the specification.
- `rejected`: explicitly rejected.
- `deferred`: deliberately postponed.

AI provenance does not automatically mean a proposal is accepted. PP-003 implements the allowed state transitions through explicit user commands.

### Section status

- `not_started`, `in_progress`, `complete`, `not_applicable`, `deferred`.

Sections are optional and user-defined. An empty section list is valid; the workspace does not force a fixed template onto every project. Section content and status are updated through user-only domain commands.

### Question status

- `open`, `answered`, `skipped`, `deferred`.

An answered question must include a valid response. Selected option IDs must belong to that question.

Each question also stores three priority dimensions as integers from 1 (low) to 5 (high):

- `impact`: consequence of a wrong assumption;
- `dependency`: importance/number of downstream choices that depend on the answer;
- `uncertainty`: how unresolved the answer is.

PP-010 uses the derived score `impact × 3 + dependency × 2 + uncertainty` to order one bounded batch (maximum eight questions). The score is not persisted; the three dimensions remain the canonical priority representation. Model-generated questions are saved only with `status: open`. Answering, skipping, or deferring requires a user-only domain command.

Duplicate detection normalizes case, punctuation, and whitespace, then applies a conservative lexical-overlap check. It is intended to catch exact and near-identical prompts, not every semantic paraphrase.

### Decision status

- `pending`, `decided`, `deferred`.

A decided record must include exactly one listed or custom selection and a decision timestamp.

### Consistency findings

PP-012 adds the consistencyFindings array. Each record contains a stable project entity ID and a 16-hex fingerprint derived from the referenced entity snapshots and finding category; a category (requirement conflict, decision conflict, or cross-entity conflict); severity (low, medium, high); a title, explanation, and suggested next step; two to six typed references to existing requirements and/or decisions; review status (open, deferred, resolved); an optional review note, required when the user marks the finding resolved; and creation/update timestamps.

Requirement-conflict findings must link to at least two requirements; decision-conflict findings must link to at least two decisions; cross-entity findings must link to at least one of each. The project schema checks category/reference shape and referential integrity. The application use case additionally permits only accepted requirements and decided decisions to be linked as conflicting commitments.

The model can propose findings but cannot resolve or defer them. Findings are persisted as open only after an explicit user save action. Resolving requires a user-authored note; deferring is a separate user action and may include a note. Neither action edits either source requirement or decision. The workspace links each finding back to the exact source cards.

### Assumption status

- `unconfirmed`, `accepted`, `rejected`, `deferred`.

An unconfirmed assumption must remain visible as an assumption, not become a requirement implicitly.

## Relationships and validation

The schema checks:
- IDs are unique across all project entities.
- Requirement links point to existing sections, questions, decisions, and references.
- Question/decision/assumption requirement links point to existing requirements.
- Decision and question option references point to existing options.
- Timestamps and content lengths are valid.
- URL references use HTTP or HTTPS.
- Unknown object fields are rejected.

The schema validates structural consistency. It does not replace domain commands or authorization rules. In particular, it cannot prove that an acceptance happened through a user action; PP-003 enforces those transitions at the domain-command boundary.

## Migration policy

The migration entry point is `migrateProjectBrief(input: unknown)`.

Version 2 adds optional `archivedAt` metadata. Version 3 adds the consistencyFindings array. Version-1 and version-2 records migrate by retaining existing user data, setting the current schema version, and initializing consistencyFindings to an empty array. Version-2 archive metadata is preserved; a missing archive field means active. Each migration is deterministic and the result is validated by the current strict schema. Version 0, malformed records, and newer unsupported versions are rejected explicitly.

For future schema upgrades:

1. Increment `PROJECT_SCHEMA_VERSION`.
2. Add a tested migration for every supported version step.
3. Keep each migration deterministic and side-effect free.
4. Validate the final result with the current schema.
5. Add fixtures representing real prior-version records.

Never guess the shape of an unversioned project or silently discard unknown fields.


## Workspace editing

PP-006 exposes the section, requirement, and assumption records through the manual workspace. User-entered requirements are created with `provenance: user` and `status: accepted`; AI-originated requirements stay `proposed` until a user-only status command accepts, rejects, or defers them. Editing requirement wording retains the first previous wording in `originalText`.

Assumptions are a separate entity from requirements. A newly recorded user assumption has `provenance: user` and `status: unconfirmed`; confirming it is an explicit user action. Open items are a derived view, not a new persisted collection: it includes proposed/deferred requirements, open/deferred questions, pending/deferred decisions, and unconfirmed/deferred assumptions.


## Agent export purpose (schema version 4)

Each section has `agentExportTarget`, defaulting to `none`. This is explicit user-authored metadata, not inferred from a section title or content:

- `none`: ordinary specification material; never included in agent-specific files.
- `repository_instructions`: when the section is complete and has content, include it under its own heading in `AGENTS.md`.
- `agent_skill`: when the section is complete and has content plus a valid description, export it as `skills/<section-key>/SKILL.md`.

Older schema versions migrate without changing their section content and default every section to `none`. This intentionally avoids retroactively turning existing brief material into instructions. The section key is the skill directory/name; the description supplies the Agent Skills `description` field. Name and description constraints are validated before export. Incomplete or invalid designated sections are omitted and listed as export issues.


## Markdown source import

PP-020 imports Markdown as a draft project. The decoded document is retained as the exact `originalRequest`; ATX headings outside fenced code blocks are projected into editable sections. The import does not infer requirements, decisions, assumptions, or answers from prose. Those collections remain empty until the user explicitly creates or reviews their contents. All derived sections begin in progress with agent export purpose `none`. This keeps source text, draft specification structure, and approved requirements distinct.
