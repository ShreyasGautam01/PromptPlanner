# Project intake and lifecycle

## Creation

The createProject command creates a versioned ProjectBrief from user-entered free-form text. The user selects quick_refinement or deep_planning; the default task category is general until a later workflow classifies it.

The exact input string is stored in originalRequest. The visible title is initialized from the first non-blank line (truncated for display when necessary), and can be renamed independently. Creation starts at revision 1 with empty structured sections, requirements, questions, decisions, assumptions, references, and export history.

Creation is a user-only domain command. It validates the complete object against ProjectBriefSchema before returning it. The first successful repository save creates a separate local revision-1 snapshot in project history; opening older projects after the database upgrade also seeds a baseline snapshot from their current saved state.

## Rename

The renameProject command trims the new title, retains the project ID and original request, and increments the revision when the title changes. A no-op rename does not create a new revision.

## Archive and restore

The archiveProject command records archivedAt and advances the revision. The restoreProject command removes the archive timestamp and advances the revision. Both require a user actor and reject invalid lifecycle transitions.

The archive timestamp was added in schema version 2. migrateProjectBrief upgrades version-1 records by preserving their fields and changing only the schema version; they are active by default because they have no archive timestamp.

## Delete

Permanent deletion is a collection operation. The UI asks for confirmation and removes the project from the project repository before removing it from the visible list.

## Persistence

PP-005 provides the IndexedDB adapter behind the ProjectRepository port. A new page load reads and validates the saved project records before presenting the project list. Version-1 ProjectBrief records are migrated to version 2 and written back transactionally.

Project mutations are persist-first: the UI updates its in-memory view only after the repository confirms the write transaction completed. On a failed save, rename, archive, restore, or delete, the previous visible state remains intact and an actionable error is shown. A failed new-project save leaves the typed request in the intake field. Invalid stored records are not silently skipped or deleted; the project list enters an explicit load-error state so the user knows that a record needs attention.

IndexedDB is scoped to the browser profile and origin. Clearing site data, using a different browser/profile/device, private browsing restrictions, or browser storage eviction can make projects unavailable. This is local persistence, not cloud synchronization or encrypted secret storage.

No model provider is involved in project creation or lifecycle operations, and no project content is sent over the network.


## Workspace editing

A newly created project still begins with empty structured arrays. PP-006 lets the user add only the brief sections that are relevant, then edit section content and status. Sections are ordered by their stable order field and are not required to be complete or applicable.

The manual workspace can add accepted user-provided requirements and edit their wording without losing the first recorded wording. Requirement provenance and status remain separate: an AI-proposed requirement is not accepted until the user invokes an explicit review action. User-recorded assumptions begin as unconfirmed and remain distinct from requirements.

Every workspace change creates a validated project revision through a user-only domain command, then saves the full project through the repository port. The visible workspace updates only after persistence succeeds. Open items are derived from unresolved requirements, questions, decisions, and assumptions rather than stored as a duplicated list.
