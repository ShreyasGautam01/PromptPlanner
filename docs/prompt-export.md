# Prompt and software specification package export contract

## Source and determinism

`compilePromptMarkdown(projectInput: unknown)` validates its input with `parseProjectBrief` and compiles a single Markdown document from that immutable snapshot. The compiler is pure: it does not read the clock, generate identifiers, access browser APIs, persist export history, call a model, or mutate the project.

The same validated snapshot must always produce byte-for-byte identical output. No generation timestamp is added. The project revision is included so a copied or downloaded artifact can be related to the saved source snapshot.

## Document sections

The document begins with the project title, workflow mode, task category, revision, and original request. The original request is preserved as text inside a fenced block whose fence is longer than any backtick run in the request.

Optional sections are included only when relevant:

- Summary appears only when it has content.
- Brief sections are sorted by their stable order, then key and ID. A section is omitted when it has neither description nor content, or when its status is `not_applicable`.
- Accepted requirements retain provenance. Previous wording and rationale are included when present.
- Proposed and deferred requirements are moved to a separate review section. Rejected requirements are excluded from active scope.
- Decided decisions include their approved selection and rationale. Pending/deferred decisions remain unresolved; a recommendation is explicitly labelled as not approved.
- Answered clarifications include the response. Open/deferred questions are unresolved. Skipped questions remain visible as intentionally skipped.
- Every assumption is listed under an explicitly separate `Assumptions (not requirements)` section, with its current status and provenance.
- URL, file, and note references are included in a references section.
- Empty optional headings are never emitted.

## Text safety

All user-authored values outside the original-request fence are escaped as plain text. Markdown punctuation is escaped so a requirement, section title, reference, or assumption cannot introduce new headings, links, raw HTML, or list items. The preview renders the generated Markdown as ordinary text; it does not interpret arbitrary HTML.

The original request is fenced rather than escaped so its line structure and punctuation remain directly inspectable. The fence length is selected from the longest run of backticks in that request.

## Browser actions

The export panel offers:

- **Copy Markdown:** use the Clipboard API when available, then attempt a document-command fallback. If both fail, the preview remains available for manual selection and the UI reports the failure.
- **Download .md:** create a Markdown Blob and trigger a local browser download with a sanitized project-title filename. The temporary object URL is revoked after the click.

Neither action changes the canonical project, increments its revision, writes export history, calls an AI provider, or sends project content over the network.


## Software specification package

`compileSoftwareSpecificationPackage(projectInput)` validates the input through the current ProjectBrief schema and returns a six-file package:

- `PROMPT.md` — the existing downstream execution handoff.
- `SPECIFICATION.md` — product intent, original request, applicable sections, accepted requirements, review-only requirements, decisions, assumptions, references, and unresolved items.
- `DECISIONS.md` — decided selections and rationale, plus pending/deferred alternatives explicitly labelled as unresolved.
- `ACCEPTANCE.md` — draft acceptance checks derived verbatim from accepted requirements.
- `TASKS.md` — an initial requirement-to-task traceability backlog and planning follow-up.
- `brief.json` — the normalized canonical ProjectBrief snapshot.

Every generated Markdown document includes the same source project revision. `brief.json` carries that revision and the full schema-versioned project state. Acceptance IDs and task IDs follow the same accepted-requirement array order, so `AC-001` and `TASK-001` refer to the same requirement.

The current ProjectBrief model stores no verification method, test result, owner, estimate, or implementation-task status. The compiler therefore labels acceptance checks as draft/unverified and task breakdown as a first-pass scaffold; it does not fabricate verification evidence, ownership, effort, dependencies, or completion.

`createSoftwareSpecificationZip(files)` writes the six files into a UTF-8 ZIP archive using the standard store method. It adds no runtime library, does not transmit content, and uses fixed archive metadata so the same file set produces the same bytes. The package is generated on demand and is not written to project export history.
