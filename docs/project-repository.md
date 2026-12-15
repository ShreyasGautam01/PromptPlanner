# Project repository and IndexedDB persistence

## Boundary

The application layer depends on the ProjectRepository port in \`src/application/ports/project.repository.ts\`:

- \`list()\` returns all validated projects.
- \`get(projectId)\` returns one validated project or null.
- \`save(project)\` saves a new project or a newer, validated revision by stable ID.
- \`delete(projectId)\` permanently removes the selected project and its local history.
- \`listHistory(projectId)\` returns validated revision snapshots and export events, newest first.
- \`recordExport(record)\` records generated-output metadata against an existing source revision.

The port contains no browser or IndexedDB types. React components receive the interface as a dependency; the composition root in \`src/main.tsx\` creates the browser adapter.

## IndexedDB adapter

\`IndexedDbProjectRepository\` stores JSON-serializable ProjectBrief records in the \`promptplanner\` database, in the \`projects\` object store keyed by \`id\`. Database version 2 adds a separate \`projectHistory\` object store, keyed by event ID and indexed by \`projectId\`. The ProjectBrief schema version is independent of the IndexedDB database version; the current ProjectBrief schema is version 4.

The adapter opens the database lazily, creates the stores and history index during upgrade, closes stale connections on \`versionchange\`, and turns open/transaction failures into ProjectRepositoryError values.

## Revision history

Every successful project save is committed with its corresponding revision snapshot in one read-write transaction spanning both stores.

- The first saved revision creates an initial snapshot.
- A higher project revision creates a new immutable snapshot with the full validated ProjectBrief, revision number, timestamp, title, changed-field labels, and a concise non-content summary.
- The adapter rejects stale revisions and refuses to overwrite content that changed without a revision increment.
- Existing databases at IndexedDB version 1 are upgraded to version 2 without rewriting or deleting project records. Existing projects receive a baseline snapshot from their current saved state when they are first read.
- The History panel previews an older snapshot read-only. There is no restore/rollback action in this milestone.
- Permanent project deletion removes all revision and export records for that project in the same transaction.

Snapshots are full project copies rather than diffs. This makes each revision independently inspectable but increases browser storage use as projects are edited. History stays local to the current browser profile and origin. Browser storage can be cleared or evicted; this is not a cloud backup or encrypted storage mechanism.

## Compiled-output history

Copying or initiating a download records a separate export event containing the output format, filename where applicable, timestamp, and exact source project revision. The event is stored in \`projectHistory\`; it does not modify ProjectBrief or increment its revision. The source revision must exist locally before an export can be recorded.

The generated Markdown/ZIP/JSON content remains deterministic and is compiled from the selected validated project snapshot. The history event records that the output was generated/download initiated; it cannot confirm that the browser or user successfully persisted the downloaded file.

The existing \`ProjectBrief.exportHistory\` field remains in the versioned project shape for compatibility. The new History UI uses the separate local history store so logging an export does not masquerade as a project-content edit.

## Validation and migration

- \`save\` validates the complete project against the current strict ProjectBrief schema before issuing a write.
- \`get\` and \`list\` pass unknown stored data through \`migrateProjectBrief\`.
- Supported older ProjectBrief schema versions are migrated and written back in a read-write transaction.
- Database version 1 is upgraded by adding the history store/index; existing project data is preserved.
- A corrupt or unsupported project/history record causes the read operation to fail explicitly. The adapter does not filter it out, overwrite it, or delete it.
- A project write and its corresponding revision snapshot commit atomically. If either fails, neither is intentionally advanced.

## Failure semantics

The UI uses persist-first updates. It does not optimistically replace a saved project and then hope the write succeeds.

- A successful operation is reflected in React state only after its transaction completes.
- A failed project creation keeps the text in the intake form.
- A failed rename keeps the rename form and the previous project title.
- A failed archive, restore, or delete leaves the prior visible project state unchanged.
- A failed history read shows a retryable error in the History panel.
- A failed export-history write is reported separately; it does not undo an already initiated file download or clipboard copy.
- A database-load failure blocks the project list and shows a retry/error state instead of presenting an empty list that could be mistaken for a new account.

Error codes are \`storage_unavailable\`, \`invalid_record\`, \`stale_revision\`, and \`operation_failed\`. UI copy should explain what failed without logging project content.

## Testing

The adapter tests use \`fake-indexeddb\` as a development-only in-memory implementation of the browser IndexedDB API. Tests cover save/reload, immutable snapshots, stale/same-revision rejection, export-to-source-revision linkage, project/history cascade deletion, ProjectBrief schema migration, IndexedDB database-version migration, corrupt-record rejection, unavailable storage, and invalid writes.

The App integration tests verify that opening a project shows a baseline snapshot and that a persisted edit appears as a new inspectable revision. The History panel tests cover snapshot preview, export entries, loading, and error states.

## Portable backup import

A project backup is the serialized, validated ProjectBrief object—not a compiled \`PROMPT.md\` or software-package export. Import parses untrusted JSON through \`migrateProjectBrief\`, then validates it with the current strict schema. Supported older schema versions are migrated; unsupported future versions and malformed records are rejected.

The import use case creates a separate active project: it replaces the project ID, sets fresh creation/update timestamps and revision 1, removes archive state, and clears embedded export history. Internal entity IDs and their relationships are retained. The project repository's \`save\` operation persists the validated copy and creates a new baseline history snapshot; the UI never saves over the source project. The browser import UI rejects files larger than 2 MB before reading them.
