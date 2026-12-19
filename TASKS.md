# PromptPlanner — Implementation Backlog

Use this file as the implementation queue. Keep tasks small enough to review and test independently. Do not mark a task complete until its acceptance checks have been run.

## Phase 1 — Manual workbench

### PP-001 — Initialize application scaffold

> **Execution note:** Scaffold implementation is being prepared on `feat/pp-001-app-scaffold`. Keep this task open until a clean dependency install and all acceptance checks (format, typecheck, lint, tests, production build) pass in CI.
- [ ] Create React + TypeScript + Vite application.
- [ ] Add formatting/linting and strict TypeScript settings.
- [ ] Add Vitest and Testing Library.
- [ ] Add a minimal CI workflow for install, typecheck, lint, and tests.
- [ ] Document exact local setup and commands in README.

**Acceptance:** Fresh clone can install dependencies and pass all configured checks.

### PP-002 — Define canonical project schema
- [x] Define `ProjectBrief` and nested entity types.
- [x] Define enums for provenance and statuses.
- [x] Add Zod runtime schemas.
- [x] Add schema version and initial migration entry point.
- [x] Add unit tests for valid and invalid data.

**Completed:** Implemented on `feat/pp-002-project-schema`. Final clean CI run [47534377732](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47534377732) passed dependency installation, formatting, typecheck, lint, 32 tests, and production build.

**Acceptance:** Project data can be validated from unknown JSON; invalid model/import data cannot enter domain state.

### PP-003 — Implement domain invariants
- [x] Preserve immutable original request.
- [x] Implement requirement proposal/accept/reject/defer commands.
- [x] Implement question answer/skip/defer commands.
- [x] Keep stable IDs when editing text.
- [x] Add unit tests for forbidden transitions.

**Completed:** Implemented on `feat/pp-003-domain-commands`. Clean read-only CI [run #47535212078](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47535212078) passed dependency installation, formatting, typecheck, lint, 62 tests, and production build.

**Acceptance:** AI-generated proposal cannot be accepted except through an explicit user action.

### PP-004 — Build intake and project list
- [x] Create project from free-form text.
- [x] Select Quick refinement or Deep planning.
- [x] Rename/archive/delete project.
- [x] Add empty, loading, and error states.

**Completed:** Implemented on `feat/pp-004-intake-project-list`. Clean PR CI [run #47552748922](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47552748922) passed dependency installation, Prettier, TypeScript typecheck, ESLint, 79 tests, and production build. Projects are reopenable during the active session; reload recovery remains PP-005.

**Acceptance:** User can create and reopen a project without any model configured.

### PP-005 — Implement local persistence
- [x] Add repository interface.
- [x] Implement IndexedDB adapter.
- [x] Validate records when loading.
- [x] Add save/reload tests.
- [x] Handle storage failure without silently losing edits.

**Completed:** Implemented on `feat/pp-005-indexeddb-persistence`. Final clean PR CI [run #47554063421](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47554063421) passed dependency installation, Prettier, TypeScript typecheck, ESLint, 89 tests across 5 files, and production build.

**Acceptance:** Reload restores the last saved project; repository implementation is not imported directly by UI components.

### PP-006 — Build project workspace
- [x] Add section navigation.
- [x] Add requirement editor and status/provenance display.
- [x] Add assumptions and unresolved-items sections.
- [x] Add responsive layout and keyboard navigation.

**Completed:** Implemented on `feat/pp-006-project-workspace`. Implementation CI [run #47555635281](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47555635281) passed dependency installation, Prettier, TypeScript typecheck, ESLint, 101 tests across 6 files, and production build. The workspace is manual-first and persist-first; original requests remain read-only, user requirements are accepted with user provenance, AI proposals require explicit review, and assumptions remain separate from requirements.

**Acceptance:** User can manually edit the brief and clearly distinguish accepted requirements, proposals, and unknowns.

### PP-007 — Compile and export PROMPT.md
- [x] Define deterministic Markdown sections.
- [x] Include only applicable sections.
- [x] Mark assumptions and unresolved decisions.
- [x] Add copy-to-clipboard.
- [x] Add Markdown download.
- [x] Test escaping and special characters.

**Completed:** Implemented on `feat/pp-007-markdown-export`. Final implementation CI [run #47557748374](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47557748374) passed dependency installation, Prettier, TypeScript typecheck, ESLint, 111 tests across 7 files, and production build. The compiler is pure and deterministic, validates its ProjectBrief input, preserves the original request in a safely sized text fence, escapes user-authored Markdown text, and keeps approved, proposed, deferred, skipped, unresolved, and assumption records distinct. The workspace supports local clipboard copy, Markdown download, and a text-only preview without changing project state or transmitting content.

**Acceptance:** Export is valid, readable, and derived from canonical project data; it does not hide unresolved items.

## Phase 2 — Ollama

### PP-008 — Define AI provider contract
- [x] Define request/result/error types.
- [x] Add cancellation and timeout support.
- [x] Define capability flags for structured output and streaming.
- [x] Add a fake provider for deterministic tests.

**Completed:** Implemented on `feat/pp-008-provider-contract`. Final clean CI [run #47560060921](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47560060921) passed dependency installation, Prettier, TypeScript typecheck, ESLint, tests across 8 files, and production build. The provider-neutral port defines typed requests/results, normalized error codes and retryability, model/provider metadata, and capability flags. Shared request controls enforce caller cancellation and bounded timeouts; the fake provider supports deterministic, no-I/O application tests. Runtime validation of model output remains the responsibility of operation-specific schemas. The streaming capability is represented, but the streaming method/event protocol is intentionally deferred; providers must report it as unavailable until implemented.

**Acceptance:** Application use cases can run against a fake provider without importing an Ollama SDK or endpoint.

### PP-009 — Implement Ollama connection and intent analysis
- [x] Add endpoint configuration and connection check.
- [x] Add model selection/input validation.
- [x] Add versioned intent-analysis operation.
- [x] Validate structured output.
- [x] Display analysis as reviewable proposals.

**Completed:** Implemented on `feat/pp-009-ollama-intent-analysis`. Code CI [run #47563293469](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47563293469) passed dependency installation, formatting, TypeScript typecheck, ESLint, 143 tests across 12 files, and the production build. The browser-fetch Ollama adapter checks server compatibility, discovers installed models, sends structured non-streaming chat requests, and enforces one timeout/cancellation boundary across each complete operation. The versioned intent-analysis use case sends only the original request and workflow/category metadata, then validates the response with Zod. The workspace previews the interpretation before an explicit save; one AI-only batch command creates unresolved requirement proposals and unconfirmed assumptions without accepting them. Endpoint/model preferences are convenience-only, and invalid credential-bearing endpoint URLs are not persisted.

**Acceptance:** Successful analysis creates proposals; provider or validation failure leaves prior project data intact.

## Phase 3 — Clarification

### PP-010 — Implement gap analysis and prioritization
- [x] Define question and option schemas.
- [x] Add impact, uncertainty, and dependency fields or a documented priority representation.
- [x] Limit question batch size.
- [x] Detect duplicate questions.

**Completed:** Implemented on `feat/pp-010-gap-analysis`. Code CI [run #47564622582](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47564622582) passed dependency installation, Prettier, TypeScript typecheck, ESLint, 156 tests across 14 files, and production build. The versioned `gap-analysis` operation sends a scoped project context, validates contextual question/option output, verifies requirement links, removes normalized and near-identical lexical duplicates, and deterministically orders candidates using `impact × 3 + dependency × 2 + uncertainty`. A single AI-only domain command saves up to eight questions as open items in one revision. Generated questions remain unanswered and can be independently skipped or deferred through existing user-only commands.

**Acceptance:** Questions are ordered, contextual, and can be skipped/deferred without blocking progress.

### PP-011 — Build clarification and wording review UI
- [x] Show why each question matters.
- [x] Show options and trade-offs.
- [x] Support custom answer, skip, and defer.
- [x] Show original and proposed wording side-by-side.
- [x] Require explicit approval.

**Completed:** Implemented on `feat/pp-011-clarification-ui`. The workspace now previews scoped Ollama gap analysis before an explicit save, then displays saved questions in priority order with impact/dependency/uncertainty, rationale, options, trade-offs, and any model recommendation. Users can answer with one/multiple choices or custom text, edit an answer, skip, or defer; each action persists one user-authored project revision, and skipped/deferred items are never treated as answers. AI-proposed requirements show the immutable original request beside the current proposed wording; the first wording is retained on edit. Editing an already-approved AI proposal returns it to proposed status and requires approval again.

**Acceptance:** Every accepted refinement remains traceable to the immutable original request and an explicit user approval action.

**Review:** Implementation is in [PR #12](https://github.com/ShreyasGautam01/PromptPlanner/pull/12). Final documentation-inclusive CI [run #47568826876](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47568826876) passed formatting, typecheck, lint, 164 tests across 16 files, and the production build.

### PP-012 — Add consistency checking
- [x] Define consistency report schema.
- [x] Detect conflicting requirements and decisions.
- [x] Present conflicts with links to relevant items.
- [x] Allow user resolution or deferral.

**Acceptance:** System reports conflicts as suggestions; it does not silently rewrite either side.

**Implementation:** Implemented on `feat/pp-012-consistency-checking`. ProjectBrief schema v3 persists findings and migrates versions 1 and 2 with an empty findings list. The versioned `consistency-check` operation sends a scoped brief, accepts only conflicts linked to existing accepted requirements or decided decisions, computes stable fingerprints from referenced entity snapshots, removes duplicate findings, and orders findings by severity. The Ollama panel previews the report before an explicit save. The review workspace links to affected items and allows explicit user resolution (with a required note) or deferral (with an optional note); deferred findings can later be resolved. Unresolved and resolved findings appear in deterministic Markdown exports. The checker never rewrites source requirements or decisions.

**Review:** [PR #13](https://github.com/ShreyasGautam01/PromptPlanner/pull/13). Code CI [run #47572414621](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47572414621) passed formatting, TypeScript, ESLint, 186 tests across 19 files, and production build. Documentation-inclusive verification is running on the final PR revision.

## Phase 4 — Exports

### PP-013 — Add software-specific specification compiler
- [x] Generate `SPECIFICATION.md`.
- [x] Generate `DECISIONS.md`.
- [x] Generate `ACCEPTANCE.md`.
- [x] Generate `TASKS.md`.
- [x] Generate `brief.json`.

**Completed:** Implemented on `feat/pp-013-software-spec-package`. A pure compiler validates one ProjectBrief snapshot and generates the five requested documents alongside the existing `PROMPT.md` handoff. All Markdown files identify the same source revision; acceptance IDs and task IDs map to the same accepted-requirement order; `brief.json` preserves the normalized canonical snapshot. Proposed requirements and unresolved decisions remain visibly separate. Acceptance checks are draft and unverified; tasks are a first-pass traceability backlog, with no fabricated verification method, owner, estimate, dependency, or completion status. A dependency-free ZIP writer packages all six files, and a software-category workspace panel previews the outputs and downloads the archive.

**Acceptance:** Exported documents are consistent with the same project snapshot.

**Validation:** [CI run #47621330391](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/47621330391) passed on the implementation revision: formatting, TypeScript, ESLint, 195 tests across 21 files, and production build.

### PP-014 — Add optional agent instruction exports
- [x] Generate `AGENTS.md` only for repository-specific instructions.
- [x] Generate Agent Skills directory only for reusable workflows.
- [x] Validate required Agent Skills frontmatter.
- [x] Add export tests.

**Completed:** Section export purpose is explicit and persisted in ProjectBrief schema v4; pre-v4 projects migrate with the safe default `none`. Completed sections designated as repository instructions compile to `AGENTS.md`; completed reusable-workflow sections compile to `skills/<name>/SKILL.md` with validated Agent Skills frontmatter. A separate task prompt is generated for each accepted requirement under `tasks/`, using the same acceptance-check identifiers as the software specification package. Proposed requirements never become task prompts. Incomplete/invalid designated sections are omitted and reported in the export panel instead of being silently promoted. The ZIP includes all eligible optional outputs and remains deterministic.

**Acceptance:** `AGENTS.md`, `SKILL.md`, and task prompts have distinct content and purposes.

**Validation:** Final documentation-inclusive CI [run #49162407811](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49162407811) passed formatting, TypeScript typecheck, ESLint, 212 tests across 22 files (including the workspace-to-Agent-Skill integration flow), and the production build.

## Phase 5 — OpenRouter

### PP-015 — Add hosted provider adapter
- [x] Review current OpenRouter authentication and API documentation before implementation.
- [x] Implement model discovery/selection with graceful unavailability.
- [x] Handle session-scoped credentials without persistent browser storage.
- [x] Add explicit hosted-data disclosure.
- [x] Handle rate limits, cancellation, and provider failures.

**Completed:** Added an optional browser-fetch OpenRouter adapter using the existing provider-neutral `ModelProvider` contract. It authenticates with a user-supplied Bearer key, discovers models available to that key through the user-scoped catalog, and offers text models advertising structured-output support. Generation uses non-streaming Chat Completions with strict JSON Schema and parameter-compatible routing. Because OpenRouter strict mode requires every object property to be required, optional properties are converted to nullable fields at the provider boundary and normalized back before the unchanged operation-specific Zod schema validates the response.

The workspace can select Ollama or OpenRouter for intent analysis, gap analysis, and consistency checking. The API key is held in component/provider memory only; it is not persisted in browser storage, the project model, exports, logs, or source. Switching away from OpenRouter clears it. Model discovery does not send project content. Each hosted analysis requires explicit acknowledgement, and acknowledgement is reset when the provider, key, or model changes. Intent analysis sends the original request and workflow/category metadata; gap and consistency analysis send scoped project context rather than the complete ProjectBrief.

Common authentication, permission, spending-limit/payment, rate-limit, timeout, malformed-response, and upstream failures are normalized without exposing provider response bodies. Numeric or HTTP-date `Retry-After` hints are shown. Generations are not automatically retried, avoiding accidental duplicate billable requests. Caller cancellation aborts the browser request, but cannot guarantee an already-started non-streaming upstream generation or charge stops. Manual editing, local persistence, Ollama, and deterministic export remain available without OpenRouter.

**Acceptance:** User can use hosted inference knowingly; project data remains available if the provider is unavailable. No provider key is persisted, and no hosted request is sent until the user explicitly acknowledges the data disclosure.

**Validation:** Final documentation-inclusive CI [run #49166830214](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49166830214) passed Prettier formatting, TypeScript typecheck, ESLint, 226 tests across 23 files, and the production build.

## Phase 6 — Evaluation foundation

### PP-016 — Add a provider-driven evaluation benchmark
- [x] Curate synthetic benchmark cases for intent analysis, gap analysis, and consistency checking.
- [x] Run each case through the existing application use case and provider-neutral `ModelProvider` port.
- [x] Capture application-validation outcome, normalized error code, provider latency, model identity, finish reason, and provider-reported token usage.
- [x] Return outputs in memory for human review without persisting requests or reports.
- [x] Define an operation-specific human review rubric and document benchmark limits.
- [x] Pass final formatting, typecheck, lint, test, and production-build gates in CI.

**Completed:** PP-016 establishes a provider-neutral evaluation baseline across the three implemented AI operations. The runner executes three synthetic cases sequentially, captures validation and provider measurements, and returns outputs for rubric-based human review. CI [run #49345735613](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49345735613) passed Prettier, TypeScript typecheck, ESLint, 231 tests across 24 files, and the production build. This is a small baseline, not a statistically representative benchmark.

**Implementation note:** The v1 set contains three synthetic cases. Application validation is automated; semantic quality remains human-reviewed. There is no benchmark UI or standalone CLI in this slice.

### PP-017 — Expand benchmark coverage across task categories
- [x] Expand intent-analysis coverage into learning, writing, and research tasks.
- [x] Expand gap-analysis coverage into data-analysis and business-planning tasks.
- [x] Add a requirement-requirement contradiction case and a compatible-constraints negative control.
- [x] Version the benchmark case set and record task category with every run result.
- [x] Pass final formatting, typecheck, lint, test, and production-build gates in CI.

**Completed:** PP-017 expands the v1 smoke baseline to ten synthetic cases across six task categories, preserves the original case IDs, adds a requirement-to-requirement contradiction and a compatible-policy negative control, and versions the report as 2.0.0 with per-case task category. CI [run #49358591851](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49358591851) passed Prettier, TypeScript typecheck, ESLint, 232 tests across 24 files, and the production build. Semantic outputs remain human-reviewed.

**Implementation note:** PP-017 expands v1 from three to ten synthetic cases across six categories. It retains the original three case IDs for continuity. The cases are review prompts, not machine-scored semantic ground truth.


### PP-018 — Add a user-facing evaluation workbench
- [x] Reuse the active provider session without duplicating credential storage or connection logic.
- [x] Run the ten-case benchmark sequentially with progress, cancellation, and no retries.
- [x] Present automatic validation, latency, model metadata, token usage, and validated outputs.
- [x] Capture operation-specific human ratings, evidence notes, reviewer confidence, and case notes.
- [x] Export the report and review record only through an explicit user action; do not persist it in projects.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Implementation:** Added a workspace evaluation panel backed by the existing provider-neutral runner. Ollama and OpenRouter reuse the connection already configured in the intent-analysis panel. The workbench runs synthetic v2.0.0 cases in sequence, shows per-case progress and application-validation outcomes, exposes the existing rubric as review controls, and allows an explicit JSON download. Credentials remain in memory; results and ratings are not written to IndexedDB or project exports. A distinct OpenRouter acknowledgement explains that only synthetic benchmark content is sent and that hosted use may incur charges. Cancellation stops later cases while retaining completed results.

**Acceptance:** A reviewer can connect a model, run the fixed suite, inspect validated outputs and case context, record rubric-aligned human judgments, and export a review record without changing the open project or persisting credentials.


**Validation:** Final documentation-inclusive CI [run #49369214328](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49369214328) passed Prettier formatting, TypeScript typecheck, ESLint, 238 tests across 25 files, and the production build.

### PP-019 — Add portable project backup and restore
- [x] Export the complete current ProjectBrief as a versioned JSON backup.
- [x] Import JSON backups through the existing schema migration and validation boundary.
- [x] Enforce a bounded file size and reject malformed or unsupported future schema versions.
- [x] Import as a separate active project with a new project ID; preserve internal IDs and references.
- [x] Reset timestamps, revision, archive state, and export history for the imported copy.
- [x] Test import isolation, migration, validation failures, and persistence behavior.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Implementation:** Added a workspace JSON backup download and a project-home import control. Import accepts files up to 2 MB, migrates supported schema versions, validates the full object graph, and creates a distinct active copy. The imported copy receives a new project ID, fresh timestamps, revision 1, no archive marker, and empty export history. Internal entity IDs and references are preserved. Existing projects are never overwritten.

**Acceptance:** A user can export a complete project, import that file into the same or another browser, and continue work in a separate project without silently replacing any existing project.


**Validation:** Final CI [run #49378550776](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49378550776) passed formatting, TypeScript typecheck, ESLint, 246 tests across 26 files, and production build.

### PP-020 — Import existing Markdown prompts and specifications
- [x] Import `.md` and `.markdown` files from the project home.
- [x] Preserve the complete decoded source in the immutable original request.
- [x] Derive a project title from the first H1 or the filename.
- [x] Convert ATX headings into editable, hierarchically named sections; ignore headings inside fenced code blocks.
- [x] Enforce the 1 MiB file limit, 100,000-character project limit, section content limit, and 100-section cap.
- [x] Keep requirements, decisions, assumptions, questions, and references empty; do not call an AI provider.
- [x] Test parsing, hierarchy, source preservation, validation, and app-level import behavior.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Implementation:** Added a Markdown import use case and project-home file control. The original decoded text becomes the immutable source request; recognized headings become ordinary editable sections. Fenced code blocks are retained without interpreting their contents as headings. Import is local-only and creates a new draft project without inferring approved requirements or making an AI request. File, character, section-body, and section-count limits are enforced.

**Acceptance:** A user can bring an existing Markdown prompt/specification into a separate PromptPlanner project, edit its structure, and still inspect the exact original text. No prose is silently elevated to an accepted requirement or decision.

**Validation:** Final standard CI [run #49542343739](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49542343739) passed formatting, TypeScript typecheck, ESLint, 259 tests across 27 files, and production build.

### PP-021 — Add local project search
- [x] Search projects by title and immutable original request text.
- [x] Compose search with the existing Active/Archived filter.
- [x] Trim the query and match case-insensitively.
- [x] Preserve recent-update ordering.
- [x] Show a clearable no-match state.
- [x] Test title/source matching, no results, and archive-filter interaction.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Implementation:** Added a labeled search field to the project home. It filters the currently selected Active or Archived list by title or immutable original request text. Search is trimmed and case-insensitive; sorting remains most-recently-updated first. A no-match message includes a clear-search action. Creating or importing a project clears the prior query so the new project remains visible. Search is local and does not change saved project content.

**Acceptance:** A user can find a project from the home screen without opening projects or changing their saved content. Search remains local, composes with the active/archive view, and never changes project ordering or state beyond filtering the displayed list.

**Validation:** Standard CI [run #49580676004](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49580676004) passed Prettier, TypeScript typecheck, ESLint, 263 tests across 27 files, and the production build.

### PP-022 — Add task-category starter outlines
- [x] Expose every existing ProjectBrief task category in the intake form.
- [x] Add optional Research, Writing, Data analysis, Debugging, and Learning outlines.
- [x] Append starter text without replacing or trimming the user's existing wording.
- [x] Select the corresponding category when a starter is applied.
- [x] Keep outline text editable and prevent automatic creation of accepted requirements.
- [x] Enforce the existing 100,000-character request limit when appending.
- [x] Test outline definitions, text-preserving append behavior, category selection, project persistence, and overflow rejection.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Acceptance:** A user can begin a research, writing, data-analysis, debugging, or learning request from a structured but editable outline. Existing wording is never replaced, the appropriate task category is saved, and no template placeholder is silently treated as an approved requirement.

**Implementation:** Shared task-category and request-length metadata remains in the existing domain schema; no project-schema migration is required. The templates are local constants and append ordinary text to the request field. See [Task categories and starter outlines](docs/task-starters.md).

**Validation:** Final PR-head CI [run #49584280259](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49584280259) passed formatting, TypeScript typecheck, ESLint, the complete test suite, and production build.

### PP-023 — Expand evaluation benchmark category and edge-case coverage
- [x] Preserve every existing PP-016/PP-017 case identifier while versioning the expanded suite.
- [x] Cover all eight supported task categories across the fixed benchmark.
- [x] Add debugging intent-analysis coverage for diagnostic uncertainty and safe handling of source data.
- [x] Add debugging gap-analysis coverage that tests not repeating supplied environment and reproduction details.
- [x] Add a conditional-compatibility negative control for offline access and synchronization after reconnection.
- [x] Keep semantic review criteria human-reviewed rather than presenting them as automated correctness assertions.
- [x] Derive workbench version and request/cancellation counts from benchmark metadata.
- [x] Update the benchmark protocol, README, roadmap, and implementation backlog.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Final implementation CI [run #49588226597](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49588226597) passed Prettier, TypeScript typecheck, ESLint, 276 tests across 28 files, and the production build.

**Acceptance:** The v3.0.0 suite contains fourteen uniquely identified synthetic cases across general, software, research, writing, data analysis, debugging, learning, and business categories. The prior ten case IDs remain stable. The new debugging cases test preservation of diagnostic uncertainty and discipline around already-known context; the new consistency negative control distinguishes offline availability from deferred synchronization. The suite continues to record automated application validation separately from human semantic judgment.

**Implementation:** Added two intent-analysis cases, one debugging gap-analysis case, and one consistency negative control. Operation coverage is six intent-analysis, four gap-analysis, and four consistency-check cases. The workbench now imports the version and case list from the same benchmark module, so the displayed request count and cancellation total cannot drift from the suite. No benchmark result is automatically scored for semantic quality. See [Evaluation benchmark](docs/benchmarking.md).

### PP-024 — Add conservative plain-text prompt import
- [x] Accept `.txt` files from the project home with the existing 1 MiB file limit.
- [x] Preserve the complete decoded source in the immutable `originalRequest`.
- [x] Derive the project title from the filename and retain plain text in one editable section.
- [x] Do not interpret Markdown-looking headings or infer accepted requirements, decisions, assumptions, questions, or references.
- [x] Share source validation, project identity, section splitting, and draft-section construction with the Markdown importer.
- [x] Keep import local-only and save as a new project without overwriting existing projects.
- [x] Test source preservation, title derivation, plain-text semantics, long-section splitting, file-size/character limits, and App persistence.
- [x] Update README, product specification, import documentation, roadmap, and backlog.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Final implementation CI [run #49590955610](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49590955610) passed Prettier, TypeScript typecheck, ESLint, 285 tests across 29 files, and production build.

**Acceptance:** A user can import a `.txt` prompt or note as a new draft project. The original decoded text remains exact and inspectable, the filename supplies the project title, and the text is shown as one editable section (split only when the schema's 50,000-character section limit requires it). Plain text is not parsed as Markdown, and no content is automatically promoted to accepted requirements or decisions.

**Implementation:** Added a shared document-import boundary for source length, project metadata, section-key generation, section splitting, and safe draft-project construction. Markdown keeps its existing heading extraction through the shared builder; plain text is handled by a separate use case and is never parsed for headings. The project-home import control accepts `.md`, `.markdown`, and `.txt` files and routes each format to its format-specific importer. See [Plain-text import](docs/plain-text-import.md).

### PP-025 — Expand evaluation benchmark with difficult task and state edge cases
- [x] Preserve all fourteen v3.0.0 case IDs and version the expanded suite explicitly.
- [x] Add business intent coverage that distinguishes hard budget/time/staffing limits from a softer reuse preference.
- [x] Add research gap-analysis coverage with an answered benchmark choice and an intentionally skipped segmentation question.
- [x] Verify that answered and skipped questions are retained in the exact scoped input sent to gap analysis.
- [x] Add a role-scoped permissions negative control to reduce false contradiction findings across different actors and resources.
- [x] Keep case criteria as human-review prompts rather than machine-scored semantic assertions.
- [x] Update benchmark protocol, README, roadmap, workbench expectations, and implementation backlog.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Final implementation CI [run #49593543539](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49593543539) passed Prettier, TypeScript typecheck, ESLint, 285 tests across 29 files, and production build.

**Acceptance:** The v4.0.0 suite contains seventeen uniquely identified synthetic cases across all eight task categories: seven intent-analysis, five gap-analysis, and five consistency-check cases. The three new cases cover hard-limit versus preference handling, not repeating answered or intentionally skipped research questions, and distinguishing admin-level access management from member-owned profile edits. All previous v3.0.0 case IDs remain unchanged. Automated application validation remains separate from human semantic review.

**Implementation:** Added a business-intent case with a strict $120 cost cap, fixed event window, two-volunteer limit, and a softer reuse preference; added a research gap case containing both an answered benchmark version and a skipped team-segmentation question; and added a consistency negative control for role/resource-scoped permissions. The runner test inspects the captured gap-analysis context to confirm that both answered and skipped question states are preserved. The benchmark remains synthetic and human-reviewed. See [Evaluation benchmark](docs/benchmarking.md).

### PP-026 — Add deeper explanations for clarification and decision options
- [x] Add a provider-neutral application use case with strict context and response schemas.
- [x] Build option context from the selected option, alternatives, question/decision context, and directly linked accepted requirements only.
- [x] Exclude the original request, project summary, unrelated records, IDs, and proposed/unapproved requirements.
- [x] Expose explanations for options in open, deferred, answered, and skipped clarification questions.
- [x] Expose an explanation action for each recorded decision option.
- [x] Reuse the workspace provider session; require the existing OpenRouter disclosure and permit configured Ollama.
- [x] Keep results ephemeral; do not change project answers, decisions, revision, persistence, or export history.
- [x] Support cancellation, structured response validation, and no automatic retry.
- [x] Add use-case and UI tests; update README, SPEC, architecture, roadmap, and privacy documentation.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Acceptance:** A user can request a deeper explanation of any clarification or recorded decision option. The result explains the option, conditions where it fits, trade-offs/risks, unknowns to verify, and a qualified fit assessment. It never selects or approves the option or mutates project state. Only the selected option, alternatives, relevant question/decision context, and directly linked accepted requirements are sent to the provider. OpenRouter use is blocked until the existing hosted-data disclosure is accepted.

**Implementation:** Added `explain-option` as a provider-neutral use case with strict Zod input/output validation and no retry or persistence. The workspace shares its active provider session and OpenRouter acknowledgement with clarification/decision option controls. Results are local UI state, and an in-flight request or completed explanation is invalidated when its source context or provider session changes. Accepted requirement links are resolved from either the requirement or question/decision side. See [Option explanations](docs/option-explanations.md).

**Validation:** Final documentation-inclusive CI [run #49603556564](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49603556564) passed Prettier, TypeScript typecheck, ESLint, 300 tests across 31 files, and production build.

### PP-027 — Compare multiple implementation approaches
- [x] Add a provider-neutral use case with strict input/output schemas and versioned operation metadata.
- [x] Build context from one recorded decision, every listed option, and directly linked accepted requirements only.
- [x] Exclude the original request, project summary, entity IDs, unrelated records, and unapproved requirements.
- [x] Assess every option against every comparison criterion and validate complete option coverage.
- [x] Return option strengths/drawbacks, criterion-level assessments, key trade-offs, unknowns, and a qualified preference/no-winner/insufficient-context outcome.
- [x] Expose comparison in the Decisions workspace using the active provider session and existing OpenRouter disclosure.
- [x] Keep comparison results ephemeral; never select an option, alter decision status, or change project revision/persistence.
- [x] Support cancellation and invalidate results when source context or provider session changes.
- [x] Add use-case, component, and workspace integration tests; update SPEC, README, architecture, roadmap, and privacy documentation.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Acceptance:** A user can compare all approaches already recorded for one decision in a responsive criteria matrix. The result explains each option's fit, strengths, drawbacks, important trade-offs, and unknowns to verify. It may identify a qualified preference only when the supplied evidence supports one; otherwise it must say no clear winner or insufficient context. The comparison never approves, selects, or saves an option. Provider input is restricted to the decision, listed options, and directly linked accepted requirements. OpenRouter use requires the existing hosted-data acknowledgement.

**Implementation:** Added `compare-approaches` as a provider-neutral use case. Synthetic `option-##` keys keep project IDs out of the provider input and structured output. The validator checks that every criterion covers every option exactly once and that every option has one summary; an invalid recommendation or incomplete comparison is rejected. The Decisions workspace reuses the active Ollama/OpenRouter session and renders an ephemeral comparison table with strengths, drawbacks, trade-offs, recommendation confidence, and unknowns. Cancellation and context/provider changes abort or invalidate results. See [Approach comparison](docs/approach-comparison.md).

**Validation:** Final documentation-inclusive CI [run #49606180782](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49606180782) passed Prettier, TypeScript typecheck, ESLint, 316 tests across 33 files, and production build.



### PP-028 — Maintain local project revision and export history
- [x] Extend IndexedDB to store validated immutable snapshots for saved project revisions.
- [x] Record changed project areas and a non-content summary for each new revision.
- [x] Upgrade existing database version-1 installations without changing or dropping project records; seed a baseline snapshot for existing projects.
- [x] Reject stale revisions and changes that attempt to modify content without incrementing the revision.
- [x] Record Markdown, software-package, and JSON-backup outputs against their exact source revision without incrementing project revision.
- [x] Add a History workspace panel with read-only snapshot inspection and a separate compiled-output timeline.
- [x] Cascade permanent project deletion to local revision and export history.
- [x] Add repository, database-upgrade, history-panel, and App integration tests; update architecture, persistence, workspace, and privacy documentation.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Final documentation-inclusive CI [run #49630479347](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49630479347) passed Prettier, TypeScript typecheck, ESLint, 326 tests across 34 files, and the production build.

**Acceptance:** Every successful project save has a corresponding locally persisted, validated snapshot. The History panel can inspect older snapshots without mutating or replacing the current project. Compiled-output events identify format, generated time, and source revision; recording an output does not modify ProjectBrief or advance its revision. Existing browser databases upgrade without data loss, and deleting a project deletes its associated history.

**Implementation:** IndexedDB database version 2 adds a `projectHistory` store indexed by project ID. Project saves write the canonical project and the matching revision snapshot in one transaction. Existing records receive a baseline snapshot on first read. Export panels record PROMPT.md copy/download, software-package ZIP, and JSON backup actions as separate history entries. The workspace exposes a read-only revision preview and compiled-output list. History is local to the current browser profile and is not included in portable backups. See [Project history](docs/project-history.md).

### PP-029 — Compare saved project revisions
- [x] Add a pure comparator for two validated snapshots from the same project.
- [x] Report project-level field changes and added, removed, or updated records across all tracked collections.
- [x] Ignore revision counters and automatic timestamps so metadata-only changes are not reported as content changes.
- [x] Add revision selectors and a read-only comparison summary to the History panel.
- [x] Reject comparisons that use different projects or are not ordered from older to newer.
- [x] Keep comparison local-only; do not mutate project state, persist comparison results, or invoke a model provider.
- [x] Add domain and workspace tests; update SPEC, README, architecture, roadmap, and history documentation.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Standard CI [run #49632846217](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49632846217) passed Prettier, TypeScript typecheck, ESLint, 332 tests across 35 files, and the production build. Vite reports a non-blocking 570.46 kB minified JavaScript chunk (159.39 kB gzip); code splitting remains a bundle-size optimization follow-up.

**Acceptance:** A user with at least two saved revisions can select an earlier and a later snapshot and inspect project-level and record-level changes. Added, removed, and updated records are distinguished; updated records identify changed fields. The comparison does not provide restore/rollback and cannot alter current project data.

### PP-030 — Create a separate project from a historical revision
- [x] Add a validated use case that copies one saved revision into a new active project.
- [x] Assign a fresh project ID, identifiable title suffix, fresh project timestamps, revision 1, and empty export history.
- [x] Preserve the selected snapshot's original request, project content, internal entity IDs, and relationships.
- [x] Add a per-revision History action that creates a copy without changing the source project or its history.
- [x] Persist the new project through the repository so it receives its own initial revision snapshot.
- [x] Test domain validation, metadata resets, content preservation, and end-to-end source/copy isolation.
- [x] Update SPEC, README, architecture, roadmap, and project-history documentation.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Standard CI [run #49635954821](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49635954821) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and the production build. Vite reports a non-blocking 572.01 kB minified JavaScript chunk (159.71 kB gzip); bundle splitting remains a future optimization.

**Acceptance:** A user can create a new project from any saved revision. The copy is active and independent, with a new project ID and revision 1. Its project content and internal references match the selected snapshot, while source history, current source state, and source export events remain unchanged. The operation is local and does not call a model provider.

### PP-031 — Split optional workspace features into lazy-loaded chunks
- [x] Lazy-load the project workspace when a saved project is opened.
- [x] Lazy-load Ollama/OpenRouter intent analysis and the evaluation workbench.
- [x] Lazy-load clarification, consistency review, and software-package export panels.
- [x] Provide accessible loading fallbacks at each feature boundary.
- [x] Preserve manual project creation, persistence, History, and export behavior.
- [x] Update integration tests for asynchronously rendered optional panels.
- [x] Document the loading boundaries and performance trade-offs.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates; record final bundle measurements.

**Validation:** Standard CI [run #49637699837](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49637699837) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. The initial JavaScript entry chunk fell from 572.01 kB (159.71 kB gzip) to 367.38 kB (109.56 kB gzip), a 35.8% minified / 31.4% gzip reduction. Optional chunks are emitted separately; Vite no longer reports an oversized chunk.

**Acceptance:** The initial project-list route does not statically import the project workspace or optional provider/evaluation/compiler panels. Opening a project fetches the workspace chunk; optional panels load independently with accessible fallbacks. No project state, data disclosure, or provider behavior changes. The build output demonstrates a smaller initial entry chunk and no new oversized required chunk.

### PP-032 — Expand benchmark coverage with difficult edge cases
- [x] Add a writing gap case for board-approved source material while respecting answered audience, channel, and tone decisions.
- [x] Add a learning gap case for an observable SQL-course completion outcome without reopening settled schedule/environment constraints.
- [x] Add a general-planning gap case for community-garden green-waste handling without repeating fixed event constraints.
- [x] Add a true consistency conflict where two individually plausible cancellation deadlines overlap for the same reservation.
- [x] Add a negative control distinguishing deletion of account-linked records from retention of irreversible non-identifiable aggregate counts.
- [x] Preserve every existing v4.0.0 case ID and increment the benchmark suite version.
- [x] Extend deterministic provider tests for scoped answered context, linked requirement references, the overlap interval, and negative-control behavior.
- [x] Update benchmarking documentation, README, roadmap, and workbench metadata expectations.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Standard CI [run #49641359532](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49641359532) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. The benchmark runner executed all 22 v5.0.0 cases with the new writing, learning, general-planning, temporal-overlap, and aggregate-retention fixtures.

**Acceptance:** The v5.0.0 benchmark contains 22 uniquely identified synthetic cases across all eight task categories: seven intent-analysis, eight gap-analysis, and seven consistency-check cases. New cases expose distinct review risks rather than repeat prior examples. Automated tests verify application-valid outputs and scoped context; semantic relevance and contradiction judgments remain human-reviewed. Previous case IDs remain unchanged.

### PP-033 — Preview document imports before creating a project
- [x] Stage Markdown and plain-text imports in memory without writing to the project repository.
- [x] Preview the proposed title, extracted section count/headings, section excerpts, and bounded original-source text.
- [x] Require an explicit Create draft project action before persistence and initial history creation.
- [x] Allow cancellation or selection of another file without changing existing projects.
- [x] Preserve the complete original source and keep requirements, decisions, assumptions, and questions un-inferred.
- [x] Test Markdown, MIME-typed Markdown, plain text, confirmation, cancellation, unsupported extensions, and oversized files.
- [x] Update SPEC, README, Markdown/plain-text import docs, and roadmap.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Validation:** Standard CI [run #49645215252](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49645215252) passed Prettier, TypeScript typecheck, ESLint, 340 tests across 36 files, and production build.

**Acceptance:** Selecting an allowed document shows an accurate, local preview and does not create or modify any saved project. The user must explicitly create the draft to persist it. Canceling or replacing the preview leaves the repository unchanged. The imported source text remains exact; no approved project facts are inferred from prose.

### PP-034 — Add a business-planning starter outline
- [x] Add an optional Business brief to the existing business category in project intake.
- [x] Cover the problem/opportunity, stakeholders, value, scope, budget/resources, fixed versus flexible timing, delivery/operations, risks, success measures, and deliverables.
- [x] Preserve existing request text when appending the outline and keep the combined request within the existing length limit.
- [x] Keep every placeholder as editable request text; do not infer accepted requirements, decisions, assumptions, or questions.
- [x] Verify the outline lookup, category selection, saved request text, and empty project-record collections.
- [x] Update SPEC, README, task-starter documentation, roadmap, and backlog.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Acceptance:** Business projects can start from an optional, editable brief without requiring a provider. Applying it preserves existing wording, selects the Business category, respects the request length limit, and creates no approved project records.


**Validation:** [CI run #50255111417](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50255111417) passed Prettier, TypeScript typecheck, ESLint, 343 tests across 36 files, and the production build.

### PP-035 — Expand benchmark coverage for data-analysis reasoning
- [x] Add an intent-analysis case that distinguishes observational association from causal claims and unsupported ROI calculations.
- [x] Add a forecasting gap-analysis case that asks which promotion features were known at each historical forecast origin.
- [x] Include answered horizon/backtest context and a decided forecast grain; test that gap analysis does not ask for them again.
- [x] Add a consistency case for two incompatible formulas assigned to the same WAPE metric.
- [x] Preserve every v5.0.0 case ID and version the expanded suite as v6.0.0.
- [x] Extend deterministic provider tests for all three cases, scoped context, and exact conflict references.
- [x] Update benchmarking documentation, README, roadmap, and backlog; derive displayed counts from benchmark metadata.
- [x] Pass formatting, typecheck, lint, tests, and production-build gates.

**Acceptance:** The twenty-five-case v6.0.0 suite covers eight intent-analysis, nine gap-analysis, and eight consistency-check cases. Data analysis is represented in all three operations, and all eight task categories appear within intent analysis. Tests verify only orchestration, schema/reference validity, and scoped inputs; semantic judgments remain human-reviewed.


**Validation:** [CI run #50297964291](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50297964291) passed Prettier, TypeScript typecheck, ESLint, 343 tests across 36 files, and the production build.

### PP-036 — Fix the default browser fetch receiver in the Ollama adapter
- [x] Reproduce the browser `Illegal invocation` failure when native `fetch` is stored unbound and invoked as an instance property.
- [x] Bind the default fetch implementation to `globalThis` while preserving dependency-injected fetchers.
- [x] Add a regression test that verifies the default fetch receiver and version/model discovery.
- [x] Document the diagnostic symptom for users running an older client bundle.
- [x] Pass formatting, typecheck, lint, unit/integration tests, and production-build gates.

**Acceptance:** With no custom fetcher supplied, the Ollama adapter checks the server version and lists installed models without a receiver-related `Illegal invocation` error. Custom fetcher injection, timeout, cancellation, and existing provider behavior remain unchanged.

**Validation:** [CI run #50527224592](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50527224592) passed formatting, TypeScript typecheck, ESLint, 344 tests across 36 files, and production build.

## Quality gates

Before each milestone is considered complete:

- [ ] Typecheck passes.
- [ ] Lint/format checks pass.
- [ ] Relevant unit and integration tests pass.
- [ ] Critical workflow has an end-to-end test.
- [ ] No secrets or user content are accidentally logged.
- [ ] README and architecture docs reflect actual implemented behavior.