# Read-only revision comparison

PromptPlanner can compare two saved project revision snapshots from the History panel.

## Selection rules

Both snapshots must belong to the same project. The earlier revision number must be lower than the later revision number. The interface defaults to the latest two available revisions and allows the user to select another pair.

## Compared data

The comparator checks project-level fields (title, summary, original request, workflow mode, task category, and archive state) and records identified by their stable IDs:

- Brief sections
- Requirements
- Clarifications
- Decisions
- Consistency findings
- Assumptions
- References

Records are classified as added, removed, or updated. Updated records list the fields whose values changed. An added or removed record is represented as a whole-record change.

Automatic timestamps and revision counters are ignored. This prevents a save that only advances metadata from appearing as a substantive project change. Creation/answer/decision timestamps are also excluded from nested record comparisons.

## Boundaries

The comparison operates only on the two validated snapshots already loaded from local history. It does not query the current project repository, call Ollama/OpenRouter, write to IndexedDB, change the project revision, or create a derived project. No restore or rollback is provided by this feature.

At least two revision snapshots must exist. A project opened after the PP-028 history upgrade may have only a baseline snapshot; earlier revisions cannot be reconstructed.


A separate History action can create a new project copy from a selected saved revision. That action is not part of the comparator: comparison remains read-only. The copy receives a new project ID and revision 1, preserves the selected snapshot's content and relationships, and leaves the original project and history unchanged. See [Project history](project-history.md).
