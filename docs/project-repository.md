# Project repository and IndexedDB persistence

## Boundary

The application layer depends on the ProjectRepository port in `src/application/ports/project.repository.ts`:

- `list()` returns all validated projects.
- `get(projectId)` returns one validated project or null.
- `save(project)` inserts or replaces a project by stable ID.
- `delete(projectId)` permanently removes the selected project.

The port contains no browser or IndexedDB types. React components receive the interface as a dependency; the composition root in `src/main.tsx` creates the browser adapter.

## IndexedDB adapter

`IndexedDbProjectRepository` stores JSON-serializable ProjectBrief records in the `promptplanner` database, in the `projects` object store keyed by `id`. The IndexedDB database version and ProjectBrief schema version are separate version numbers: database version 1 describes the object-store layout; ProjectBrief schema version 2 describes each stored document.

The adapter opens the database lazily, creates the object store on first open, closes stale connections on `versionchange`, and turns open/transaction failures into ProjectRepositoryError values.

## Validation and migration

- `save` validates the complete project against the current strict ProjectBrief schema before issuing a write.
- `get` and `list` pass unknown stored data through `migrateProjectBrief`.
- Supported older project schema versions are migrated and written back in a read-write transaction.
- A corrupt or unsupported record causes the read operation to fail explicitly. The adapter does not filter it out, overwrite it, or delete it.
- A migration write is committed only when the complete IndexedDB transaction succeeds.

## Failure semantics

The UI uses persist-first updates. It does not optimistically replace a saved project and then hope the write succeeds.

- A successful operation is reflected in React state only after its transaction completes.
- A failed project creation keeps the text in the intake form.
- A failed rename keeps the rename form and the previous project title.
- A failed archive, restore, or delete leaves the prior project list state unchanged.
- A database-load failure blocks the project list and shows a retry/error state instead of presenting an empty list that could be mistaken for a new account.

Error codes are `storage_unavailable`, `invalid_record`, and `operation_failed`. UI copy should explain what failed without logging project content.

## Testing

The adapter tests use `fake-indexeddb` as a development-only in-memory implementation of the browser IndexedDB API. Tests cover save/reload through a new repository instance, stable-ID upsert, delete, version-1 record migration, corrupt record rejection, unavailable storage, and invalid writes.

The App integration tests create a project, unmount the app, mount it again with a new repository instance pointing at the same database, and reopen the saved project. This verifies the application/repository boundary as well as the adapter.

## Portable backup import

A project backup is the serialized, validated `ProjectBrief` object—not a compiled `PROMPT.md` or software-package export. Import parses untrusted JSON through `migrateProjectBrief`, then validates it with the current strict schema. Supported older schema versions are migrated; unsupported future versions and malformed records are rejected.

The import use case creates a separate active project: it replaces the project ID, sets fresh creation/update timestamps and revision 1, removes archive state, and clears export history. Internal entity IDs and their relationships are retained. The project repository's `save` operation persists the validated copy; the UI never saves over the source project. The browser import UI rejects files larger than 2 MB before reading them.

## Backup and restore validation

The PP-019 import use case, UI flow, and persistence isolation are covered by automated tests. Final CI [run #49378550776](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49378550776) passed formatting, TypeScript typecheck, ESLint, 246 tests across 26 files, and production build.
