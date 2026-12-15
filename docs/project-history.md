# Project revision and export history

PromptPlanner maintains a browser-local history alongside the canonical ProjectBrief. History is a persistence concern, not another editable copy of current project state.

## Records

The IndexedDB `projectHistory` store contains two validated record kinds:

- **Revision:** the project ID, revision number, recorded timestamp, title, changed-field labels, short summary, and complete validated ProjectBrief snapshot.
- **Export:** the project ID, output format, generated timestamp, source project revision, and filename when available.

A revision record is keyed by project and revision. An export event has its own ID and points to the revision from which the output was compiled.

## Transaction behavior

The project repository writes the current ProjectBrief and the matching revision record in the same read-write transaction. A save cannot advance the project without also saving its snapshot. The repository rejects older revisions and rejects changed content that reuses the current revision number.

Existing IndexedDB version-1 databases are upgraded to version 2 by creating the history store and project index. Existing project records are not rewritten or removed by the database layout upgrade. When an older project is first read, a baseline snapshot is created for its current saved revision; earlier revisions that predate PP-028 cannot be reconstructed.

The first project save creates the initial snapshot. Subsequent successful saves create one snapshot for each new revision. The change summary lists project areas such as sections, requirements, decisions, or assumptions; it does not duplicate their text.

## Compiled outputs

The Markdown export panel records a PROMPT.md event after clipboard copy succeeds or a download is initiated. The software package panel records the ZIP event after download initiation. The project backup panel records the JSON backup event after download initiation.

An export event records the exact `projectRevision` used by the compiler. It does not update ProjectBrief, change the project revision, or alter the snapshot. The event confirms that the output action was generated/initiated, not that the user kept a downloaded file. The generated artifact itself is not copied into history; it can be regenerated from the stored source snapshot where the compiler supports that format.

## User interface

The workspace History panel presents project revisions and compiled outputs separately. A user can inspect a snapshot's original request, sections, requirements, and decisions, compare any two revisions, or create a separate project copy from a historical snapshot. A snapshot preview and comparison are read-only. The copy action creates a new project and never rolls the current project backward.

If local history cannot be loaded, the panel shows an error and retry action rather than presenting a misleading empty history. If an export action succeeds but its metadata event fails to persist, the export panel reports the history-recording failure separately.

## Privacy and storage limitations

All history records remain in IndexedDB for the current browser profile and origin. They are not transmitted to a model provider, synchronized across devices, encrypted by PromptPlanner, or included in portable project backups. Deleting a project permanently deletes its associated revision and export history in the same transaction.

Revision snapshots are complete project copies. This provides independently inspectable history but increases local storage consumption as projects change. Browser quota limits, storage eviction, or clearing site data can make both current projects and their history unavailable. There is no automatic pruning in this milestone; the app does not silently discard older history.


## Comparing revisions (PP-029)

The History panel can compare any two saved snapshots from the same project. The earlier selector must point to a lower revision number than the later selector.

The comparison is calculated locally from the two validated snapshot records. It reports project-level changes and added, removed, or updated records across brief sections, requirements, clarifications, decisions, consistency findings, assumptions, and references. Updated records list the fields that changed. Revision counters and automatic timestamps are excluded so a timestamp-only save does not appear as a substantive content change.

Comparison is read-only. It does not write to IndexedDB, modify the current ProjectBrief, create a new revision, invoke a model provider, or offer restore/rollback. It requires at least two saved revisions; imported or pre-PP-028 projects may initially have only a single baseline snapshot.


## Creating a separate copy from a revision (PP-030)

Each saved revision can be used to create a new active project copy. The selected immutable snapshot is validated before the copy is created.

The new copy receives a fresh project ID, a title suffix identifying the source revision, fresh project-level creation/update timestamps, revision 1, an active (unarchived) state, and empty embedded export history. It preserves the snapshot's original request, workflow/category, sections, requirements, clarifications, decisions, consistency findings, assumptions, references, internal entity IDs, and cross-record relationships. Separate export-history events are not copied.

Saving the copy creates its own initial history snapshot under the new project ID. The source project, its current revision, its other snapshots, and its export events remain unchanged. The copy is local-only, does not call a model provider, and is not an in-place restore or rollback.
