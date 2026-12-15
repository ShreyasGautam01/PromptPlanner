# Project workspace

## Navigation

The workspace provides keyboard-operable links to the overview, requirements, assumptions, open items, revision history, and each user-defined brief section. On narrow screens, the navigation becomes a horizontally scrollable row. The underlying content remains in the document and can also be reached by normal page navigation.

## Brief sections

Projects begin with no forced section template. Users add a section when it is relevant, then edit its title, body, and status. The available statuses are \`not_started\`, \`in_progress\`, \`complete\`, \`not_applicable\`, and \`deferred\`. Section IDs are stable; display order is append-only within the current implementation.

Section text is part of the canonical ProjectBrief and is persisted as a complete project revision. A failed save leaves the previous saved revision visible.

## Requirements

A requirement entered directly by the user is recorded as accepted and has user provenance. Future model-generated requirements use the AI proposal path and remain proposed until a user explicitly accepts, rejects, or defers them. Users may edit requirement wording; the domain command retains the first prior wording in \`originalText\`.

The workspace displays status and provenance independently so that, for example, an accepted AI-proposed requirement remains identifiable as AI-originated.

## Assumptions and open items

Assumptions are not requirements. A user-entered assumption starts as unconfirmed; the user may explicitly confirm, reject, or defer it. The open-items view is derived from proposed/deferred requirements, open/deferred questions, pending/deferred decisions, and unconfirmed/deferred assumptions.

An empty open-items view means no such records are currently present. It is not a claim that the project is complete or free of missing information.

## Persistence and privacy

All edits use user-only domain commands and the ProjectRepository interface. The workspace reflects new state only after IndexedDB confirms the save. The manual workflow does not call a model provider or transmit project content. Projects remain local to the browser profile and origin, subject to the storage limitations described in the README.

## Revision history and compiled outputs

The History workspace panel separates saved project revisions from generated-output events.

Each successful save creates an immutable local snapshot of the corresponding validated ProjectBrief revision. The entry records when it was saved and which project areas changed; the snapshot can be inspected without replacing the current project. The panel does not offer restore/rollback in this milestone.

The compiled-outputs list records PROMPT.md copy/download actions, software-package ZIP downloads, and JSON backup downloads. Each event identifies the output type, generated time, filename where applicable, and source revision. Export events are stored separately from ProjectBrief and do not increment the project revision. A history record means that an output was generated or a browser action was initiated; it does not prove the user kept the downloaded file.

History is local to the current browser profile and origin. It is not synchronized, encrypted, or included in portable project backups. Permanently deleting a project also deletes its local revision and export history.

## PROMPT.md export

The export panel compiles the currently saved ProjectBrief snapshot into a single Markdown file. The compiler is pure and deterministic: the same snapshot produces the same bytes. It does not call a model or mutate the project. The surrounding export action records separate local metadata after clipboard copy succeeds or a download is initiated.

The document always includes the project title, workflow/category metadata, revision, and the exact original request in a dynamically sized fenced text block. It adds the summary only when present. Custom brief sections are ordered by their stable order field and included only when they have a description or content and are not marked \`not_applicable\`.

Accepted requirements and decided decisions appear in approved sections. Proposed/deferred requirements, pending/deferred decisions, open/deferred questions, and skipped questions have separate labels. Answered clarification responses are included. Every assumption is listed under \`Assumptions (not requirements)\` with its status and provenance. User-supplied references are included by reference type. Empty optional sections are omitted; explicitly rejected requirements are not included as active scope.

User-authored plain text is escaped so Markdown punctuation cannot introduce headings, links, HTML, or new list structure. The original request uses a dynamically sized code fence so embedded backticks cannot close its block. The preview is rendered as text, not interpreted HTML.

Copy uses the browser Clipboard API when available and a document-command fallback otherwise. Download creates a \`text/markdown\` Blob and derives a sanitized \`.md\` filename from the project title. Both actions are local to the browser; neither transmits project content.

