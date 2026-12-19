# PromptPlanner — Delivery Roadmap

The roadmap is organized around demonstrable vertical slices. A phase is complete only when its acceptance checks pass; a directory or UI mock alone does not count as completion.

## Phase 0 — Specification foundation

**Goal:** Establish a stable source of truth before implementation.

Deliverables:
- Product requirements and acceptance criteria.
- Architecture boundaries and provider strategy.
- Canonical data model proposal.
- Agent instructions and architecture decision records.
- Initial task backlog.

Exit criteria:
- Product scope and non-goals are explicit.
- Critical data invariants are documented.
- First implementation slice is bounded and testable.

## Phase 1 — Usable manual workbench

**Goal:** A user can create, edit, save, resume, and export a project without any AI provider.

Deliverables:
- React/TypeScript/Vite foundation.
- Responsive application shell.
- New-project intake screen.
- Project workspace and section navigation.
- Initial `ProjectBrief` Zod schema.
- IndexedDB repository adapter.
- Manual editing of requirements and decisions.
- Deterministic `PROMPT.md` compiler.
- Copy and Markdown download.

Exit criteria:
- Manual workflow works from creation through export.
- Reload restores a project.
- Original request and provenance invariants are tested.
- No model API is required.

## Phase 2 — First local AI vertical slice

**Goal:** Ollama can analyze an initial request and return a validated interpretation.

Deliverables:
- Provider interface.
- Ollama adapter and connection test.
- Versioned intent-analysis prompt and schema.
- Validation and bounded error recovery.
- UI to review AI interpretation as proposals.

Exit criteria:
- Valid response becomes proposed project data.
- Invalid/unavailable response leaves project unchanged.
- User must explicitly accept proposed requirements.

## Phase 3 — Adaptive clarification

**Goal:** The app asks useful, prioritized questions and incorporates reviewed answers.

Deliverables:
- Gap-analysis operation.
- Question/option schema.
- Clarification interface.
- Answer/custom answer/skip/defer actions.
- Requirement wording comparison and approval.
- Basic contradiction reporting.

Exit criteria:
- User can complete a meaningful deep-planning flow.
- Low-impact questions do not block export.
- All proposals retain provenance and approval status.

## Phase 4 — Software planning and package export

**Goal:** Generate a useful software specification package.

Deliverables:
- Software-specific sections and templates.
- Decision explanations and trade-off comparisons.
- Acceptance-criteria generation and review.
- Multi-file Markdown ZIP export.
- Conditional `AGENTS.md` generation.
- Optional Agent Skill export when explicitly requested.

Exit criteria:
- Export contains only applicable sections.
- Unresolved items are clearly marked.
- `AGENTS.md` and `SKILL.md` follow their distinct purposes.

## Phase 5 — Hosted model provider

**Status: Completed · PP-015**

**Goal:** Users can optionally connect a hosted model provider.

Deliverables:
- OpenRouter adapter using the provider-neutral contract.
- Key-scoped model discovery and strict structured-output routing.
- Explicit local/hosted provider and model selection with hosted-data disclosure.
- Session-memory-only credential handling; no browser/project/export persistence.
- Normalized authentication, permission, payment, rate-limit, timeout, and upstream errors.
- Retry guidance from `Retry-After`, cancellation, and manual fallback. Billable generations are not automatically retried; cancellation cannot guarantee upstream non-streaming work stops.

Exit criteria met:
- No provider key is persisted in local project storage or exports.
- Users know which content leaves the device and which upstream provider receives it.
- Hosted provider failure does not corrupt project state or block manual editing, Ollama, persistence, or export.

**Validation:** [CI run #49166830214](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49166830214) passed formatting, TypeScript typecheck, ESLint, 226 tests across 23 files, and production build.

## Phase 6 — Quality and expansion

**Goal:** Improve reliability using representative evaluation rather than intuition alone.

**Implemented first in PP-016 — provider-driven evaluation benchmark:**
- Three synthetic cases cover intent fidelity with explicit exclusions, consequential gap questions without repetition, and a cross-entity requirement/decision contradiction.
- A provider-neutral runner invokes the real application use cases sequentially and records application-validation outcomes, normalized failures, latency, model identity, finish reason, and known token usage.
- Outputs are returned in memory for human review; the benchmark does not persist project content or automatically retry requests.
- An operation-specific rubric separates semantic judgments from schema/reference validation.

**Validation:** [CI run #49345735613](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49345735613) passed formatting, typecheck, ESLint, 231 tests across 24 files, and production build.

**Implemented in PP-017 — multi-category benchmark expansion:**
- Expanded the suite from three to ten synthetic cases across software, learning, writing, research, data analysis, and business.
- Added question-generation cases with answered scope constraints, a requirement-to-requirement contradiction, and a compatible-constraints negative control.
- Versioned the suite as 2.0.0 and included task category on each case result while retaining the original baseline case IDs.

**Validation:** [CI run #49358591851](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49358591851) passed formatting, typecheck, ESLint, 232 tests across 24 files, and production build.

**Implemented in PP-018 — user-facing evaluation workbench:**
- Reuses the provider session already configured for workspace analysis, without a second credential store.
- Runs all ten synthetic cases sequentially with progress, cancellation, and no automatic retries.
- Presents application validation and provider measurements separately from human semantic ratings.
- Captures operation-specific rubric scores, evidence notes for extreme ratings, reviewer confidence, and observations.
- Exports the report and review record only on explicit download; it does not persist results or synthetic prompts in project storage.
- Requires a separate acknowledgement before sending synthetic benchmark content to OpenRouter; hosted requests may incur charges.

**Validation:** Final documentation-inclusive CI [run #49369214328](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49369214328) passed formatting, TypeScript typecheck, ESLint, 238 tests across 25 files, and production build.

**Implemented in PP-019 — portable project backup and restore:**
- Download the complete validated `ProjectBrief` as a JSON backup, distinct from the generated prompt/specification handoffs.
- Import through the existing migration and strict Zod validation boundary, with a 2 MB file-size limit.
- Create a new active project with a fresh project ID, timestamps, revision, and empty export history; preserve all internal IDs and references.
- Never overwrite existing projects during import.

**Validation:** Final CI [run #49378550776](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49378550776) passed formatting, TypeScript typecheck, ESLint, 246 tests across 26 files, and production build.

**Implemented in PP-020 — Markdown prompt and specification import:**
- Import `.md` and `.markdown` files into a new draft project, without AI calls or external uploads.
- Preserve complete original Markdown as the source request and derive editable sections from ATX headings outside fenced code blocks.
- Keep requirements, decisions, assumptions, questions, and references empty; extracted text is not treated as approved intent.
- Enforce 1 MiB file, 100,000-character project, 50,000-character section body, and 100-section limits.
- Document supported syntax and import boundaries in [Markdown import](docs/markdown-import.md).

**Validation:** [CI run #49542343739](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49542343739) passed formatting, TypeScript typecheck, ESLint, 259 tests across 27 files, and production build.

**Implemented in PP-021 — local project discovery:**
- Search the current Active or Archived project list by title or immutable original request text.
- Trim and case-normalize the query while retaining recent-update ordering.
- Provide a clearable no-match state and clear stale search when creating or importing a project.
- Keep search local and read-only with respect to persisted project records.

**Validation:** [CI run #49580676004](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49580676004) passed Prettier, TypeScript typecheck, ESLint, 263 tests across 27 files, and production build.

**Implemented in PP-022 — task-category starters:**
- Exposed all eight existing task categories in project intake.
- Added editable outlines for research, writing, data analysis, debugging, and learning.
- Outlines append to the request, preserve existing wording, and remain ordinary draft text.
- No requirements are inferred and no model is called when a template is applied.
- Enforced the canonical 100,000-character request limit.

**Validation:** PP-022 final CI [run #49584280259](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49584280259) passed formatting, TypeScript typecheck, ESLint, tests, and production build.

**Implemented in PP-023 — expanded evaluation coverage:**
- Expanded the suite from ten to fourteen synthetic cases across all eight supported task categories.
- Added debugging intent analysis for diagnostic uncertainty and safe source-data handling.
- Added debugging gap analysis that checks whether known environment and reproduction details are respected rather than asked again.
- Added an offline-access/deferred-sync negative control to distinguish different network states from a true contradiction.
- Preserved the previous case identifiers and versioned the suite as v3.0.0.
- Derived workbench version, request count, and cancellation total directly from benchmark metadata.

**Validation:** Final implementation CI [run #49588226597](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49588226597) passed Prettier, TypeScript typecheck, ESLint, 276 tests across 28 files, and production build.

**Implemented in PP-024 — conservative plain-text import:**
- Added `.txt` import beside the existing Markdown importer, sharing size, character, metadata, and section-limit validation.
- Preserved the exact decoded source; plain text remains one editable section and Markdown-looking lines are not interpreted.
- Kept imported sections in progress with no agent-export purpose, and left requirements, decisions, assumptions, questions, and references empty.
- Kept the import local-only and created a new project rather than overwriting existing projects.
- Documented the supported `.txt` boundary and source-trust model in [Plain-text import](docs/plain-text-import.md).

**Validation:** Final implementation CI [run #49590955610](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49590955610) passed Prettier, TypeScript typecheck, ESLint, 285 tests across 29 files, and production build.

**Implemented in PP-025 — difficult benchmark task and state edge cases:**
- Added a business-intent case that distinguishes a strict cost ceiling and fixed event window from a softer operational preference.
- Added a research gap-analysis case with one answered benchmark-selection question and one intentionally skipped segmentation question.
- Verified that the application passes both answered and skipped question states to the gap-analysis provider context.
- Added a role-scoped permissions negative control to check whether consistency analysis avoids conflicts between administrator access management and member-owned profile settings.
- Preserved the previous fourteen case IDs and versioned the suite as v4.0.0 with seventeen cases across all eight task categories.

**Validation:** Final implementation CI [run #49593543539](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49593543539) passed Prettier, TypeScript typecheck, ESLint, 285 tests across 29 files, and production build.

**Implemented in PP-026 — deeper option explanations:**
- Added on-demand explanations for clarification options and recorded decision options.
- Reused the configured workspace provider session; OpenRouter explanations are gated by the existing hosted-data acknowledgement.
- Restricted provider input to one option, alternatives, relevant question/decision context, and directly linked accepted requirements.
- Kept results ephemeral; they do not change project answers, decisions, revisions, persistence, or exports.
- Added cancellation and strict structured response validation; no automatic retry is performed.

**Validation:** Final documentation-inclusive CI [run #49603556564](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49603556564) passed Prettier, TypeScript typecheck, ESLint, 300 tests across 31 files, and production build.

**Implemented in PP-027 — implementation approach comparison:**
- Added an on-demand comparison for all options already recorded under a project decision.
- Evaluated every option against each criterion and validated complete, non-duplicated option coverage.
- Restricted provider input to the decision, listed alternatives, and directly linked accepted requirements; generated synthetic option keys instead of transmitting project IDs.
- Returned option-level fit, strengths/drawbacks, key trade-offs, unknowns, and a qualified preference/no-winner/insufficient-context outcome.
- Kept results ephemeral and user-controlled; the comparison cannot select or approve an option.
- Reused the active workspace provider and OpenRouter data-sharing acknowledgement.

**Validation:** Implementation CI [run #49606180782](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49606180782) passed Prettier, TypeScript typecheck, ESLint, 316 tests across 33 files, and production build.

**Implemented in PP-028 — local project revision and export history:**
- Added a separate IndexedDB history store for immutable ProjectBrief snapshots and compiled-output events.
- Made project writes and their matching revision snapshots atomic; rejected stale and same-revision content changes.
- Upgraded database v1 to v2 without discarding project records and seeded baseline snapshots for existing projects.
- Added a History workspace panel to inspect read-only snapshots and see generated outputs linked to their source revision.
- Recorded Markdown, software-package, and JSON-backup actions without incrementing the project revision.
- Deleted history with the owning project and documented local-storage growth/privacy limits.

**Validation:** Final documentation-inclusive CI [run #49630479347](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49630479347) passed Prettier, TypeScript typecheck, ESLint, 326 tests across 34 files, and the production build.

**Implemented in PP-029 — read-only project revision comparison:**
- Added a pure comparator for validated snapshots belonging to the same project.
- Compared project fields and stable-ID records across sections, requirements, clarifications, decisions, consistency findings, assumptions, and references.
- Distinguished additions, removals, and updates, with changed-field labels for updated records.
- Ignored revision counters and automatic timestamps to avoid reporting metadata-only changes.
- Added earlier/later revision selectors and an entirely local, read-only comparison view to History.
- Kept comparison separate from project persistence and AI providers; no restore or rollback action is provided.

**Validation:** Standard CI [run #49632846217](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49632846217) passed Prettier, TypeScript typecheck, ESLint, 332 tests across 35 files, and production build. The build reports a non-blocking 570.46 kB minified JavaScript chunk (159.39 kB gzip).

**Implemented in PP-030 — create a separate project from a historical revision:**
- Added a validated use case that clones one immutable history snapshot into a distinct project.
- Gave the copy a new project ID, revision 1, fresh project timestamps, an active state, an identifying title suffix, and empty embedded export history.
- Preserved the selected snapshot's full project content, entity IDs, and relationships.
- Added a History action for every saved revision; saving the copy creates its own initial snapshot.
- Kept the source project and its revision/export history unchanged. No model provider is called and no in-place rollback is offered.

**Validation:** Standard CI [run #49635954821](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49635954821) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. Vite reports a non-blocking 572.01 kB minified JavaScript chunk (159.71 kB gzip).

**Implemented in PP-031 — lazy-load optional workspace features:**
- Deferred loading of the project workspace until a project is opened.
- Split intent analysis (including Ollama/OpenRouter), the evaluation workbench, clarification and consistency panels, and software-package export into feature chunks.
- Added independent accessible loading fallbacks so one optional panel does not block the others.
- Kept manual project storage and current project state independent of provider/evaluation chunks.

**Validation:** Standard CI [run #49637699837](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49637699837) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. The initial entry chunk fell from 572.01 kB (159.71 kB gzip) to 367.38 kB (109.56 kB gzip), a 35.8% minified / 31.4% gzip reduction. Optional panels are separate chunks and the build no longer emits Vite's oversized-chunk warning.

**Implemented in PP-032 — expand the benchmark with difficult edge cases:**
- Versioned the suite as v5.0.0 and expanded it from 17 to 22 synthetic cases while preserving every existing case ID.
- Added writing, learning, and general-planning gap cases for approved source material, observable course outcomes, and community-event waste handling.
- Added a temporal-overlap cancellation conflict and a negative control for account-data deletion versus irreversible aggregate retention.
- Extended fake-provider tests to verify linked references and prevent repeated questions for answered context.
- Kept semantic judgments human-reviewed; these tests assert case execution, scoped context, schema-valid outputs, and expected fixture structure.

**Validation:** Standard CI [run #49641359532](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49641359532) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. The v5.0.0 runner completed all 22 synthetic cases; prior case IDs were preserved.

**Implemented in PP-033 — preview document imports before creation:**
- Changed Markdown and plain-text import from immediate persistence to a staged in-memory preview.
- Preview the proposed title, extracted sections, short content excerpts, and bounded original source text.
- Persist only after an explicit Create draft project action; cancel or replace a preview without writing to IndexedDB.
- Preserve exact original text and do not infer accepted requirements, decisions, assumptions, or clarifications.

**Validation:** Standard CI [run #49645215252](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49645215252) passed Prettier, TypeScript typecheck, ESLint, 340 tests across 36 files, and production build.

**Implemented in PP-034 — Business planning starter outline:**
- Added an optional Business brief to the existing Business category.
- Covered the problem/opportunity, stakeholders, desired value, offering scope, budget/resources, fixed versus flexible timing, delivery/operations, risks, success measures, and deliverables.
- Preserved existing request wording and kept placeholders as editable request text; no provider calls or approved project records are created.
- Reused the existing request character limit and generic starter-template intake flow.

**Validation:** [CI run #50255111417](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50255111417) passed Prettier, TypeScript typecheck, ESLint, 343 tests across 36 files, and production build.

**Implemented in PP-035 — benchmark coverage for data-analysis reasoning:**
- Added an observational data-analysis intent case that distinguishes association from causal inference and avoids unsupported ROI calculations.
- Added a forecasting gap case around which promotion data were available at each historical forecast origin, while preserving answered horizon/backtest context and the decided forecast grain.
- Added a consistency conflict for incompatible weighted and unweighted formulas assigned to the same WAPE metric.
- Expanded the suite from 22 to 25 synthetic cases and versioned it as v6.0.0 without changing previous case IDs.
- Added deterministic application-use-case tests for all three cases; semantic judgments remain human-reviewed.

**Validation:** [CI run #50297964291](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50297964291) passed Prettier, TypeScript typecheck, ESLint, 343 tests across 36 files, and production build.

**Implemented in PP-036 — repair the default browser fetch receiver in the Ollama adapter:**
- Bound the default browser `fetch` function to `globalThis` before storing it on the provider instance; injected fetchers remain unchanged.
- Added a regression test that fails when the default fetch receiver is not the global object and verifies version/model discovery.
- Documented the `Illegal invocation` symptom for outdated client bundles.

**Validation:** [CI run #50527224592](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50527224592) passed formatting, TypeScript typecheck, ESLint, 344 tests across 36 files, and production build.

**Remaining expansion candidates:**
- Expand the benchmark across additional categories, task types, and difficult edge cases.
- Add additional document formats only when user workflows justify their parsing and trust boundaries.

- Browser extension or desktop wrapper only if user research supports the added friction and maintenance.
- Optional cloud sync only after a clear privacy/security design.

The initial benchmark is intentionally small. It is a repeatable baseline, not a statistically representative evaluation or evidence of downstream task improvement.

## Explicitly not on the critical path

- Automatic browser control of ChatGPT/Gemini/Claude consumer websites.
- User accounts, teams, payments, and hosted storage.
- Autonomous code execution or repository mutation.
- Dozens of domain templates before the core software-planning workflow is proven.