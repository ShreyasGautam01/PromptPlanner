# Project workspace

## Navigation

The workspace provides keyboard-operable links to the overview, requirements, assumptions, open items, and each user-defined brief section. On narrow screens, the navigation becomes a horizontally scrollable row. The underlying content remains in the document and can also be reached by normal page navigation.

## Brief sections

Projects begin with no forced section template. Users add a section when it is relevant, then edit its title, body, and status. The available statuses are `not_started`, `in_progress`, `complete`, `not_applicable`, and `deferred`. Section IDs are stable; display order is append-only within the current implementation.

Section text is part of the canonical ProjectBrief and is persisted as a complete project revision. A failed save leaves the previous saved revision visible.

## Requirements

A requirement entered directly by the user is recorded as accepted and has user provenance. Future model-generated requirements use the AI proposal path and remain proposed until a user explicitly accepts, rejects, or defers them. Users may edit requirement wording; the domain command retains the first prior wording in `originalText`.

The workspace displays status and provenance independently so that, for example, an accepted AI-proposed requirement remains identifiable as AI-originated.

## Assumptions and open items

Assumptions are not requirements. A user-entered assumption starts as unconfirmed; the user may explicitly confirm, reject, or defer it. The open-items view is derived from proposed/deferred requirements, open/deferred questions, pending/deferred decisions, and unconfirmed/deferred assumptions.

An empty open-items view means no such records are currently present. It is not a claim that the project is complete or free of missing information.

## Persistence and privacy

All edits use user-only domain commands and the ProjectRepository interface. The workspace reflects new state only after IndexedDB confirms the save. The manual workflow does not call a model provider or transmit project content. Projects remain local to the browser profile and origin, subject to the storage limitations described in the README.


## PROMPT.md export

The export panel compiles the currently persisted ProjectBrief snapshot into a single Markdown file. The compiler is pure and deterministic: the same snapshot produces the same bytes. It does not add generation timestamps, call a model, write export history, or change project revisions.

The document always includes the project title, workflow/category metadata, revision, and the exact original request in a dynamically sized fenced text block. It adds the summary only when present. Custom brief sections are ordered by their stable order field and included only when they have a description or content and are not marked `not_applicable`.

Accepted requirements and decided decisions appear in approved sections. Proposed/deferred requirements, pending/deferred decisions, open/deferred questions, and skipped questions have separate labels. Answered clarification responses are included. Every assumption is listed under `Assumptions (not requirements)` with its status and provenance. User-supplied references are included by reference type. Empty optional sections are omitted; explicitly rejected requirements are not included as active scope.

User-authored plain text is escaped so Markdown punctuation cannot introduce headings, links, HTML, or new list structure. The original request uses a dynamically sized code fence so embedded backticks cannot close its block. The preview is rendered as text, not interpreted HTML.

Copy uses the browser Clipboard API when available and a document-command fallback otherwise. Download creates a `text/markdown` Blob and derives a sanitized `.md` filename from the project title. Both actions are local to the browser; neither transmits project content.


## Clarifications

The Ollama panel can run the versioned gap-analysis operation against a scoped project context. The result is previewed before a separate save action assigns stable IDs and stores the questions as open items. The gap-analysis context includes the original request, applicable brief sections, requirement text/provenance/status, decisions, assumptions, and existing question/answer summaries; it excludes persistence/export metadata and references.

The Clarifications panel sorts saved questions by the deterministic PP-010 priority score. Each card explains why the question matters, displays its options and trade-offs, marks any model recommendation without selecting it automatically, and shows its priority dimensions. A user can answer with custom text, one option, or multiple options; a saved answer can be edited. Open questions can be skipped or deferred, and deferred questions can be answered or skipped. These are independent user actions. No question blocks editing or export.

Every change uses the corresponding user-only domain command and is displayed as saved only after the repository write succeeds. AI question generation and saving do not answer, skip, or defer questions.

## Wording review

AI-proposed requirements display the immutable original request alongside the current proposed wording. This is source context, not a claim that the proposal is a verbatim excerpt. Editing retains the first AI wording in the originalText field. The user must separately approve a proposal; editing an already-approved AI proposal returns it to proposed status so the revised wording requires a fresh approval.


## Consistency review

The optional Ollama consistency operation receives a scoped brief: the original request, applicable sections, requirements and their statuses, decisions with options/selections/rationale, assumptions, clarification summaries, and prior finding fingerprints/statuses. It excludes project IDs, revisions, export metadata, and external references.

The checker looks for explicit contradictions between accepted requirements and decided decisions. It does not treat missing details, dependencies, proposed requirements, pending decisions, or deferred items as approved commitments. Each candidate must link to at least two exact existing entities, with category-specific reference rules. The application verifies those links and computes a stable fingerprint from the linked entity snapshots; unchanged findings are filtered on later runs.

The Ollama panel previews the report and its suggested next steps before the user chooses to save it. Saving creates open review findings in one project revision; it does not edit the linked entities. The Consistency review panel sorts by severity, provides direct links to the original requirement/decision cards, and supports explicit resolution or deferral. A resolution requires a user-authored note; a deferral may include a note. Deferred findings can later be resolved with a note. Persisted PROMPT.md exports include unresolved and resolved findings with their review state.


## Markdown import

The project home accepts `.md` and `.markdown` files up to 1 MiB. Import is local and does not call an AI provider. The full decoded document is retained in the immutable original request; level-one through level-six ATX headings outside fenced code blocks become editable workspace sections. A document title comes from the first H1 or falls back to the filename. The import does not infer accepted requirements, decisions, assumptions, or answers. See [Markdown import](markdown-import.md) for parsing and size limits.


## Project discovery

The project home provides local search over the currently selected Active or Archived list. Matching is case-insensitive and trims surrounding query whitespace. It searches the project title and immutable original request text; it does not search generated summaries, section bodies, or other project records. Results retain the existing most-recently-updated-first ordering. A no-match state offers a clear-search action. Search does not modify project data or transmit content.



## Task categories and starter outlines

Project intake supports General, Software, Research, Writing, Data analysis, Debugging, Learning, and Business categories. The category is metadata supplied to model operations and does not itself create scope. Optional outlines for Research, Writing, Data analysis, Debugging, and Learning are appended as ordinary request text. Existing wording is preserved, the result remains editable, and placeholders are not accepted requirements. Template application is local-only; see [Task categories and starter outlines](task-starters.md).
