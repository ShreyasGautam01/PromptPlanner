# PromptPlanner — Architecture

- **Status:** Proposed architecture
- **Version:** 0.1.0

## 1. Architectural direction

Build a local-first, browser-based application with a provider-independent domain layer. The initial application should be useful without a backend, account, or paid model. The browser stores projects locally; inference is an optional capability supplied by a configured provider.

The architecture should make it possible to replace the model provider without changing the project data model, clarification workflow, or export compiler.

## 2. High-level components

```text
┌──────────────────────────────────────────────────────────────┐
│                         React UI                              │
│ Intake · Workspace · Clarification · Review · Export          │
└──────────────────────────────┬───────────────────────────────┘
                               │ user actions / view models
┌──────────────────────────────▼───────────────────────────────┐
│                      Application layer                        │
│ Project commands · Workflow orchestration · Validation        │
└─────────────┬───────────────────────┬────────────────────────┘
              │                       │
┌─────────────▼───────────┐  ┌────────▼────────────────────────┐
│ Domain / canonical data │  │ AI provider interface           │
│ ProjectBrief + rules   │  │ Ollama · OpenRouter · future     │
└─────────────┬───────────┘  └─────────────────────────────────┘
              │
┌─────────────▼───────────┐  ┌─────────────────────────────────┐
│ Persistence adapter     │  │ Export compiler                 │
│ IndexedDB                │  │ PROMPT.md · ZIP · agent files   │
└─────────────────────────┘  └─────────────────────────────────┘
```

## UI loading boundaries

The project list and manual workspace shell should not eagerly load optional provider integrations or evaluation tooling. `App` lazy-loads the project workspace when a project is opened. The workspace lazy-loads intent analysis (including Ollama/OpenRouter adapters), the evaluation workbench, clarifications, consistency review, and the software-package export panel. Each boundary has an accessible local loading state.

Lazy loading is a presentation/performance boundary only. It does not move business logic into the browser loader, change domain state, add network persistence, or make a provider mandatory. A failed optional feature chunk must not imply that the saved project has been lost; the manual project data and repository remain independent.

## 3. Proposed technology choices

| Concern | Initial choice | Reason / caveat |
|---|---|---|
| App shell | React + TypeScript + Vite | Familiar, fast browser-first development |
| UI styling | Tailwind CSS + accessible component primitives | Consistent UI without making business logic depend on a UI kit |
| Runtime validation | Zod | Validate persisted data and untrusted model output at boundaries |
| Workflow state | Start with explicit domain commands/reducer; add Zustand only if needed | Avoid premature state-library complexity |
| Local persistence | IndexedDB via a small adapter (Dexie is an option) | Supports multiple local projects and structured data |
| Model integration | Provider interface + separate adapters | Prevent provider-specific logic leaking into product features |
| Markdown generation | Deterministic templates | Stable, testable exports from canonical data |
| ZIP export | A maintained browser-compatible ZIP package | Add only when multi-file export is implemented |
| Unit/component tests | Vitest + Testing Library | Test domain rules and UI interactions |
| End-to-end tests | Playwright | Verify critical user journeys |
| Hosting | Static hosting (e.g. Vercel) | No mandatory server required for local/manual workflow |

Do not install all proposed libraries at once. During the scaffold milestone, verify current stable versions and add dependencies only when the corresponding vertical slice needs them.

## 4. Layer responsibilities

### Domain layer

Owns serializable domain types and invariants:

- project, section, requirement, question, option, decision, assumption, and reference types;
- requirement provenance and status transitions;
- rules such as an AI proposal requiring user approval before acceptance;
- schema version and migration boundaries.

It must not import React, provider SDKs, IndexedDB, or UI components.

### Workspace presentation

The project workspace is a presentation of canonical `ProjectBrief` state, not a second data store. Workspace interactions call user-only domain commands for section editing, requirement review, and assumption disposition. The UI persists the resulting complete project revision through the `ProjectRepository` port and only reflects a change after the save succeeds. Navigation uses semantic links to workspace regions and remains usable with a keyboard; the navigation layout collapses into a horizontally scrollable row on narrow screens.

The workspace keeps the original request read-only. User-entered requirements are explicitly marked accepted with user provenance; uncertain premises are stored as unconfirmed assumptions. Proposed/deferred requirements, open/deferred questions, pending/deferred decisions, and unconfirmed/deferred assumptions are grouped as open items. An empty open-items list is not presented as an automated completeness judgment. AI-proposed requirements show the immutable original request alongside the current proposal; the first generated wording is retained when the user edits. Editing an accepted AI proposal returns it to proposed status so the changed wording must be approved again.

The Clarifications panel displays saved questions in priority order. It supports single-choice, multiple-choice, and custom answers, revision of saved answers, skip, and defer. Each transition uses a user-only domain command and is reflected only after repository persistence succeeds. Skipped/deferred questions remain unresolved history rather than becoming answers. Each clarification option and recorded decision option can also request an on-demand explanation through the active workspace provider session. The explanation request includes only the selected option, alternatives, relevant question/decision context, and directly linked accepted requirements. Results remain ephemeral, are schema-validated, and cannot mutate the saved answer or decision. OpenRouter use is gated by the existing hosted-data acknowledgement.

Recorded decisions also expose an on-demand implementation-approach comparison. The provider-neutral `compare-approaches` use case sends only the decision question/context, all listed alternatives, and directly linked accepted requirements; synthetic option keys replace project entity IDs. The structured response must assess every option against every criterion and may return a qualified preference, no clear winner, or insufficient context. The workspace renders an ephemeral comparison matrix, does not write a recommendation into the decision, and aborts/invalidates results when the source context or provider session changes. OpenRouter use is gated by the same hosted-data acknowledgement.


### Consistency review

The consistency review panel presents versioned model findings only after a preview and explicit save. The application validates that each finding links to existing accepted requirements or decided decisions; it fingerprints the referenced entity snapshots and removes duplicates against prior findings. Findings remain open until a user records a resolution note or defers them with an optional note. A resolved finding requires a note. The consistency checker is read-only and never rewrites requirements or decisions.

The software specification compiler parses one `ProjectBrief` snapshot and creates `PROMPT.md`, `SPECIFICATION.md`, `DECISIONS.md`, `ACCEPTANCE.md`, `TASKS.md`, and `brief.json` from that normalized snapshot. The Markdown artifacts include the same source revision; requirement IDs are carried through the specification, acceptance checks, and implementation tasks. Draft acceptance checks are derived verbatim from accepted requirements and remain unverified because the current model does not store test methods or results. The task backlog is a traceability scaffold, not a sprint plan; owners, estimates, and dependencies are not invented.

Agent-facing exports are compiled separately from the same snapshot. A section's explicit `agentExportTarget` selects `repository_instructions` or `agent_skill`; the default `none` prevents ordinary brief content from entering agent instructions. Only complete, non-empty sections are eligible. Repository instructions become `AGENTS.md`; reusable workflows become `skills/<name>/SKILL.md` with validated Agent Skills metadata; accepted requirements produce separate `tasks/AC-###-*.md` task prompts. Task prompts use the acceptance ID sequence from the package compiler and include only directly linked decisions, questions, assumptions, and references. These formats are intentionally not interchangeable. The ZIP writer packages the combined output without mutating the project.


### Application layer

Coordinates use cases:

- create/update/archive project;
- create an independent project copy from one validated historical revision without changing the source project;
- analyze initial request;
- generate gap analysis;
- preview and explicitly save generated clarification questions;
- submit, revise, skip, or defer a user answer;
- edit and explicitly approve AI-proposed wording;
- accept/reject/edit a proposal;
- run consistency check;
- compare recorded implementation approaches without changing the user's decision;
- compile/export project, deterministic software specification package, and opt-in agent-facing files.

Use cases should receive dependencies through interfaces so tests can substitute fake providers and persistence.

### Provider layer

Expose a small provider-neutral contract. Example conceptual interface:

```ts
export interface ModelProvider {
  id: string;
  capabilities: {
    structuredOutput: boolean;
    streaming: boolean;
  };
  generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>>;
}
```

The implementation should use typed operation contracts rather than allowing arbitrary UI components to construct provider-specific HTTP requests.

Provider adapters own endpoint details, model identifiers, request options, parsing, timeout/cancellation, and provider error normalization.

The provider port is defined in `src/application/ports/model-provider.ts`. Requests carry an operation name/version, typed input, optional system prompt and JSON Schema, model override, caller `AbortSignal`, and bounded timeout. Results report the provider and actual model identifiers plus finish metadata. Runtime operation schemas remain in application use cases; generic TypeScript output types do not replace validation of untrusted model output.

Provider adapters share `src/providers/shared/with-request-controls.ts` to compose caller cancellation with timeout, abort underlying work, and normalize unexpected failures. Provider failures use `ModelProviderError` with a stable code, provider ID, and explicit retryability hint. User-facing error messages must not include prompts, credentials, or complete model responses.

PP-008 adds a deterministic `FakeModelProvider` for tests. It requires no network, SDK, endpoint, or credentials and does not retain request input. The contract currently supports complete responses only. Capability metadata includes structured-output and streaming flags, but the streaming API/event protocol is deferred; adapters must report streaming as unavailable until that interface exists.

#### Ollama implementation and considerations

PP-009 implements `src/providers/ollama/ollama-provider.ts` using the documented HTTP API, without importing the Ollama SDK. It defaults to `http://127.0.0.1:11434`, checks `GET /api/version` and requires Ollama 0.5.0 or newer for JSON Schema structured output, discovers installed models with `GET /api/tags`, and sends complete structured requests to `POST /api/chat` with `stream: false` and the operation's JSON Schema in `format`. The API adapter parses the JSON envelope; the application use case separately validates the decoded content against its versioned Zod schema.

- Treat Ollama as an optional service running on the user's machine.
- Provide an explicit connection check and installed-model selection.
- Handle unavailable server, CORS/origin configuration, unavailable model, malformed JSON, schema-invalid output, timeout, and cancellation.
- Browser cross-origin access depends on Ollama's allowed origins. A local Vite origin may need to be added to `OLLAMA_ORIGINS`; see [Ollama setup](docs/ollama-provider.md).
- Do not assume a deployed PromptPlanner origin can reach localhost without explicit user configuration. The endpoint refers to the user's browser machine, not the deployment server.
- Only the original request and workflow/category metadata are sent for intent analysis. Do not send the full saved project by default.
- Ollama has no authentication layer in the default local setup. Keep it bound to loopback; never expose an unauthenticated Ollama server to the public network.

#### OpenRouter implementation (PP-015)

The browser adapter in `src/providers/openrouter/openrouter-provider.ts` uses the OpenRouter HTTP API directly. It validates user-supplied API keys, queries the authenticated `/api/v1/models/user` catalog, and offers text models that advertise structured-output support. Generation uses non-streaming Chat Completions with strict JSON Schema response formatting and `provider.require_parameters: true`; runtime operation-specific Zod validation remains mandatory.

The UI requires explicit hosted-data acknowledgement before sending project content. Intent analysis sends the immutable original request plus workflow/category metadata. Gap and consistency operations send scoped project context. Model and upstream-provider logging, retention, and training policies may differ; the user must review the applicable policies and decide whether the content is appropriate to transmit.

The API key remains in page memory only and is never persisted in browser storage, project data, exports, or logs. This is not server-side secret isolation: scripts executing in the page and browser extensions can access a client-side credential. Users should use a dedicated key with a spending limit. No shared key proxy or server-side credential service is included.

Provider failures are normalized, `Retry-After` hints are surfaced, and billable generations are not automatically retried. Cancellation aborts the browser request but cannot guarantee that a non-streaming upstream generation or charge stops. Manual editing, local persistence, Ollama, and exports remain usable without OpenRouter.

### Persistence layer

Expose a repository interface, for example:

```ts
export interface ProjectRepository {
  list(): Promise<ProjectBrief[]>;
  get(projectId: string): Promise<ProjectBrief | null>;
  save(project: ProjectBrief): Promise<void>;
  delete(projectId: string): Promise<void>;
  listHistory(projectId: string): Promise<ProjectHistoryRecord[]>;
  recordExport(record: ProjectExportHistoryEntry): Promise<void>;
}
```

The UI and application use cases must depend on the `ProjectRepository` port, not IndexedDB directly. The browser adapter lives in `src/persistence/indexeddb/` and is wired at the composition root in `src/main.tsx`. Validate records when loading them and migrate older supported ProjectBrief versions deterministically.

PP-005 implements this boundary with IndexedDB. React state is updated only after repository writes complete; failed writes preserve the previous visible project and show an actionable error. Corrupt stored records are not silently skipped, so load failure is distinguishable from a genuinely empty project list.

PP-028 extends the browser database to version 2 with a separate `projectHistory` object store indexed by project ID. The store contains validated immutable ProjectBrief snapshots for saved revisions and independent export events. A `save` transaction writes the current project and its matching snapshot atomically; a failed history write therefore cannot leave the current project ahead of its history. A same-revision content change or a stale revision is rejected.

The history store is not part of canonical `ProjectBrief` state. Export events refer to the exact source revision and do not increment the project revision. The History panel previews and compares snapshots read-only. A separate application use case can create a new project from an older snapshot, resetting only root identity/lifecycle metadata and embedded export history while preserving all project content and relationships; it never mutates the source project. Existing projects receive a baseline snapshot during read, and permanent project deletion removes associated history in the same transaction. Browser-local history may increase IndexedDB storage usage.

PP-029 adds a pure revision-comparison function over two validated history entries. It compares project metadata and stable-ID records, ignores automatic timestamp/revision changes, and returns a summary of field-level additions, removals, and updates. The History panel presents this result read-only; comparison has no repository, provider, or mutation dependency.


### Export layer

Compile output from a validated immutable snapshot of `ProjectBrief`. The first single-file compiler lives in `src/compiler/prompt-markdown.ts`; it has no React, storage, provider, clock, or random-ID dependencies. Equivalent project snapshots produce byte-for-byte identical `PROMPT.md` content.

The compiler includes accepted requirements and decided decisions in their approved sections. Proposed/deferred requirements, pending/deferred decisions, open/deferred questions, intentionally skipped questions, and assumptions are clearly labelled rather than promoted or hidden. User-authored plain text is escaped before it is placed into Markdown; the original request is preserved inside a dynamically sized text fence. Empty optional sections and sections marked not applicable are omitted.

The workspace export panel handles browser-only clipboard and Markdown download actions. A failed copy/download reports an error; it does not mutate canonical project state. No LLM is used to format the final Markdown. LLMs propose structured content; deterministic code compiles it.

## 5. Canonical data model and state rules

The canonical TypeScript/Zod schema is implemented in `src/domain/project/project.schema.ts`. The persisted shape and validation rules are documented in [`docs/domain-model.md`](docs/domain-model.md).

Mandatory invariants:

- `originalRequest` is preserved exactly and is never overwritten by AI refinement.
- `archivedAt` is optional archive metadata in schema version 2; absence means the project is active.
- Every requirement has a stable ID, provenance, status, timestamps, and optional links to originating entities.
- Provenance distinguishes `user`, `ai_proposed`, and `derived_from_decision`.
- Requirement status distinguishes `proposed`, `accepted`, `rejected`, and `deferred`.
- Questions distinguish `open`, `answered`, `skipped`, and `deferred`; answered questions require a valid response.
- Decisions distinguish `pending`, `decided`, and `deferred`; decided records require a selected option/custom selection and timestamp.
- Assumptions remain separately represented and distinguish `unconfirmed`, `accepted`, `rejected`, and `deferred`.
- An AI-generated change is a proposal. Only the user-only domain commands in `src/domain/project/project.commands.ts` may accept it.
- Domain commands validate the incoming and resulting project, reject unauthorized actors and invalid transitions, preserve the original request, and increment revisions without mutating prior state.
- The actor field is an application contract, not a browser security boundary; UI handlers must derive `user` from intentional interaction and AI adapters must use `ai`.
- Unknown fields and unsupported schema versions are rejected, not silently discarded.
- `migrateProjectBrief(input: unknown)` is the single entry point for validating/migrating persisted or imported project data.
- The application layer depends on the `ProjectRepository` port; only the IndexedDB adapter imports browser database APIs.
- Persist-first UI mutations do not update the project list until repository transactions succeed.

## 6. Workflow state machine

Project-level lifecycle (illustrative):

```text
DRAFT
  ├─ analyze ─> ANALYZED
  ├─ manual edit ─> DRAFT
  └─ export ─> READY_FOR_EXPORT (when minimum validation passes)

ANALYZED
  ├─ clarify ─> IN_REVIEW
  ├─ manual edit ─> IN_REVIEW
  └─ export ─> READY_FOR_EXPORT (with unresolved markers)

IN_REVIEW
  ├─ more questions ─> IN_REVIEW
  ├─ user resolves decisions ─> REVIEWED
  └─ export ─> READY_FOR_EXPORT

REVIEWED
  ├─ change requirement ─> IN_REVIEW
  └─ compile ─> READY_FOR_EXPORT
```

This is not a rigid wizard. Users can navigate between sections and export with unresolved items when they explicitly choose to do so. The state machine represents readiness, not navigation locks.

## 7. AI operation contracts

Use separate prompt templates and schemas for:

- `IntentAnalysis`
- `GapAnalysis`
- `QuestionSet`
- `OptionExplanation`
- `RefinementProposal`
- `ConsistencyReport`

Every AI call should include only the relevant context, not automatically send the entire project. Include the operation/schema version in request metadata for debugging and evaluation.

### Gap analysis (PP-010)

`analyzeGaps` is operation `gap-analysis`, version `1`. It builds a scoped context from the original request, non-applicable-filtered brief sections, requirements and their provenance/status, decisions, assumptions, and existing questions with their saved answers. It excludes persistence/export metadata, references, and unrelated project fields; it does not send the complete `ProjectBrief`.

The operation returns no more than eight question candidates. Every candidate includes a contextual `whyItMatters`, a response type, priority dimensions, optional choices/trade-offs, an optional recommended option index, and links only to existing requirement IDs. Free-text questions have no options; choice questions have at least two.

Priority dimensions are integers from 1 (low) to 5 (high):
- `impact`: consequence of making the wrong assumption;
- `dependency`: number/importance of downstream choices that rely on the answer;
- `uncertainty`: how unresolved the answer is.

Application code—not the model—computes `priorityScore = impact × 3 + dependency × 2 + uncertainty` and orders questions from highest to lowest, preserving model order for exact ties. The score is derived and is not added to persisted ProjectBrief data.

Duplicate detection first compares normalized prompts and then uses a conservative lexical-overlap heuristic. It removes duplicates against previously saved questions and within the current batch, while reporting how many candidates were removed. This is deterministic lexical deduplication, not a claim of complete semantic duplicate detection.

The AI save command persists the accepted batch as `open` questions in one project revision. It cannot answer, skip, defer, or decide questions. Existing user commands continue to control those transitions; unresolved questions do not block editing or export.

### Validation and failure handling

1. Validate input before sending.
2. Show which provider/model is about to receive the content.
3. Send a bounded request with cancellation support.
4. Parse and validate returned structured data.
5. If invalid, optionally attempt a bounded repair; never loop indefinitely.
6. Apply output as proposals, not accepted facts.
7. Persist valid state changes independently from model execution.
8. If the call fails, preserve project data and offer retry/manual continuation.

## 8. Security and privacy boundaries

- Local project storage is the default. Clearly explain that browser profile data can still be lost if the user clears site data; offer export/backup.
- Do not add analytics that transmit prompt/project content.
- Avoid logging raw prompts, provider credentials, or complete model responses by default.
- Sanitize or safely render Markdown; do not render arbitrary HTML from imports or model output.
- Treat imported files, external references, and model responses as untrusted data, not executable instructions.
- Keep provider credentials out of persisted project exports unless the user explicitly and knowingly includes them (default: never include them).
- Do not run generated scripts or execute user-provided code.

## 9. Suggested source structure

```text
src/
  app/                 # route composition and application shell
  features/
    intake/
    workspace/
    clarification/
    requirement-review/
    decision-support/
    export/
    settings/
  domain/
    project/
    requirement/
    decision/
    workflow/
  application/
    use-cases/
    ports/
  providers/
    ollama/
    openrouter/
  persistence/
    indexeddb/
  compiler/
    markdown/
    package/
  shared/
    components/
    validation/
    utilities/
  test/
```

Avoid creating empty directories for hypothetical future features. Add each folder when its first real implementation is introduced.

## 10. Testing strategy

### Domain tests

- AI proposal cannot be accepted without explicit user command.
- Original request remains unchanged after refinement.
- Requirement status transitions are valid.
- Question answer/skip/defer transitions are valid.
- Consistency findings link only to existing accepted requirements and decided decisions; only user actions resolve or defer them.
- Stable IDs remain stable when a requirement is edited.

### Application tests

- Provider errors do not alter the last saved project.
- Invalid model output and links to unapproved/nonexistent entities are rejected.
- Consistency reports are read-only until an explicit user save action.
- Project creation and resume work through repository interfaces.
- Export includes accepted requirements and marks unresolved items.
- All software-package files share one validated project revision and trace accepted requirements into acceptance and task documents.
- ZIP archive entries preserve exact generated file contents and are deterministic for the same snapshot.

### Component tests

- Review actions are accessible and have correct labels.
- Clarification options support keyboard interaction.
- Empty/no-provider states remain usable.

### Evaluation benchmark

- Curated synthetic tasks exercise each implemented analysis operation through its real application use case.
- The runner records application-validation outcomes and provider metadata separately from human semantic ratings.
- Semantic fidelity, relevance, and contradiction precision are not inferred from schema validity; they require rubric-based human review.

### End-to-end tests

- Create project → answer or skip questions → accept requirement → export Markdown.
- Reload project → verify data and decision state persist.
- Simulate provider unavailable → continue manual editing and export.

## 11. Architecture decisions

See `docs/adr/` for the accepted/proposed decision records. Revisit decisions when new evidence or constraints justify doing so; record significant changes rather than silently changing architecture.