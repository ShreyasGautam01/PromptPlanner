# Project intake and lifecycle

## Creation

The createProject command creates a versioned ProjectBrief from user-entered free-form text. The user selects quick_refinement or deep_planning; the default task category is general until a later workflow classifies it.

The exact input string is stored in originalRequest. The visible title is initialized from the first non-blank line (truncated for display when necessary), and can be renamed independently. Creation starts at revision 1 with empty structured sections, requirements, questions, decisions, assumptions, references, and export history.

Creation is a user-only domain command. It validates the complete object against ProjectBriefSchema before returning it.

## Rename

The renameProject command trims the new title, retains the project ID and original request, and increments the revision when the title changes. A no-op rename does not create a new revision.

## Archive and restore

The archiveProject command records archivedAt and advances the revision. The restoreProject command removes the archive timestamp and advances the revision. Both require a user actor and reject invalid lifecycle transitions.

The archive timestamp was added in schema version 2. migrateProjectBrief upgrades version-1 records by preserving their fields and changing only the schema version; they are active by default because they have no archive timestamp.

## Delete

Permanent deletion is a collection operation rather than a mutation to the project brief. The PP-004 UI asks for confirmation and removes the project from the in-memory collection.

## Persistence boundary

PP-004 intentionally uses session memory so the manual intake and project lifecycle can be reviewed before storage is introduced. Projects can be reopened from the list while the page remains loaded, but they are lost on refresh. PP-005 will add a ProjectRepository port and IndexedDB implementation, validate records during load, and test save/reload behavior. UI components must continue to avoid direct IndexedDB access.

No model provider is involved in any PP-004 operation, and no project content is sent over the network.
