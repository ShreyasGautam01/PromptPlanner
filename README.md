# PromptPlanner

**Think it through. Then prompt.**

PromptPlanner is a local-first prompt and specification workbench. It helps users express what they want, discover consequential gaps, understand relevant choices, approve refinements, and export portable instructions for the AI system they choose.

It is not a button that merely makes prompts longer. Its job is to improve the quality of the underlying request while preserving the user's intent and making every AI-generated assumption visible.

## Product principles

1. **User intent is authoritative.** AI suggestions never silently become requirements.
2. **Decisions before verbosity.** Ask about consequential uncertainty; do not inflate prompts with irrelevant detail.
3. **Structured source of truth.** Store projects as validated structured data; render Markdown and agent files from that data.
4. **Provider independence.** Core workflows must not depend on a particular model vendor.
5. **Local-first and cost-conscious.** Projects work without accounts or paid APIs. Users may choose local or hosted inference.
6. **Portable outputs.** Generated artifacts should work outside PromptPlanner.
7. **Recoverable workflow.** Users can edit, defer, skip, undo, and resume without losing work.

## Current implementation

The repository now contains the PP-001 scaffold through PP-034 business-planning starter outline:

- React 19 + TypeScript + Vite 8 application shell with strict TypeScript, ESLint, Prettier, Vitest, and GitHub Actions CI.
- Zod `ProjectBrief` schema version 4, including archive metadata, persisted consistency findings, explicit per-section agent-export purpose, and deterministic migrations from versions 1, 2, and 3.
- Pure domain commands for requirement/question review and project creation, rename, archive, and restore operations.
- A no-provider intake flow with Quick refinement and Deep planning modes.
- Eight selectable task categories, plus six optional editable starter outlines for research, writing, data analysis, debugging, learning, and business. Outlines append to the request without replacing user wording and never create accepted requirements automatically.
- An IndexedDB-backed project repository behind an application-facing interface.
- Local project history in a separate IndexedDB store: immutable snapshots for every saved revision, non-content change summaries, and export events tied to their source revision. Users can inspect and compare historical snapshots, or create a separate project copy from an older revision without replacing the current project; export events do not increment project revisions.
- Read-time validation, transactional schema migrations, save/reload recovery, and explicit corrupt-record/storage error handling.
- Persist-first UI mutations: projects are shown as updated only after their storage transaction succeeds.
- A manual project workspace with navigable brief sections, editable section content/status, and requirement/assumption review.
- A deterministic `PROMPT.md` compiler with accepted/unresolved status separation, escaped user text, clipboard copy, Markdown download, and an inspectable preview.
- A provider-neutral model-generation port with typed request/result/error contracts, timeout and cancellation handling, and a deterministic fake provider for tests.
- An optional browser-to-local Ollama adapter with endpoint validation, server-version compatibility check (Ollama 0.5.0+), connection/model discovery, non-streaming structured chat, and normalized transport errors.
- An optional OpenRouter adapter with API-key-scoped model discovery, structured-output model filtering, strict JSON Schema chat completions, normalized authentication/permission/payment/rate-limit errors, request cancellation, and no automatic billable retries.
- A provider selector that lets users choose local Ollama or hosted OpenRouter for intent analysis, gap analysis, and consistency checking; model output remains preview-only until an explicit save.
- Hosted-data acknowledgement before sending project context to OpenRouter. API keys remain in browser component memory only and are not stored in project data, browser storage, exports, source files, or logs; browser-side keys are not server-side secrets.
- A versioned intent-analysis use case that sends only the original request and workflow/category metadata, validates the model response with Zod, and previews its interpretation before saving AI-proposed requirements and unconfirmed assumptions.
- A versioned gap-analysis use case that sends a scoped brief context, validates up to eight clarification questions, links them only to existing requirements, removes duplicate prompts, and deterministically prioritizes the remaining questions.
- An Ollama gap-analysis action that previews prioritized questions and options before an explicit save.
- A clarification review UI for custom, single-choice, and multiple-choice answers, recommendation use, answer revision, skip, and defer; each action is persisted as an explicit user decision.
- An on-demand option explanation for clarification choices and recorded decision options. It reuses the configured workspace provider, explains fit/trade-offs/unknowns, requires the existing OpenRouter disclosure, and remains ephemeral rather than changing project decisions. See [Option explanations](docs/option-explanations.md).
- A side-by-side comparison of alternatives recorded under a project decision. It evaluates every option against relevant criteria, exposes cross-option trade-offs and unknowns, and returns a qualified preference or no winner without selecting or persisting a choice. It reuses the active provider and OpenRouter disclosure; results remain ephemeral. See [Approach comparison](docs/approach-comparison.md).
- Side-by-side source-request and AI-proposed requirement wording review. Editing an accepted AI proposal returns it to proposed status so revised wording must be approved again.
- A versioned consistency-check operation that compares accepted requirements and decided decisions, validates linked IDs, fingerprints entity snapshots, removes duplicate findings, and ranks results by severity.
- A consistency review workspace that previews reports before saving open findings, links directly to affected requirements/decisions, and records user-authored resolution or deferral notes without silently rewriting either side.
- A deterministic software specification package compiler generates `SPECIFICATION.md`, `DECISIONS.md`, `ACCEPTANCE.md`, `TASKS.md`, and canonical `brief.json` alongside `PROMPT.md`; all documents identify the same source project revision.
- Software package downloads are assembled into a dependency-free ZIP archive and previewed before download. Draft acceptance checks and implementation tasks retain traceability to approved requirements and do not invent verification evidence, owners, estimates, or task status.
- Optional agent exports distinguish repository-specific `AGENTS.md` instructions, reusable Agent Skills (`skills/<name>/SKILL.md`), and requirement-specific task prompts (`tasks/AC-###-*.md`). Sections must be explicitly assigned an export purpose; designated content must be complete, and Agent Skill `name`/`description` frontmatter is validated before inclusion.
- Local Ollama endpoint/model preferences (no credentials) and explicit warnings when an analysis destination is not a loopback address.
- Domain-model, domain-command, lifecycle, repository documentation, and adapter/App integration tests.
- A provider-driven evaluation benchmark (v5.0.0) with twenty-two synthetic cases across all eight task categories, including newsletter source verification, SQL learning outcomes, community-event waste handling, temporal-overlap contradictions, and account-deletion/aggregate-retention negative controls. Application validation, latency, and token measurements remain separate from human semantic review.
- A user-facing evaluation workbench that reuses the active Ollama/OpenRouter session, runs cases sequentially with progress and cancellation, separates schema validation from human ratings, and exports an explicit JSON review record without saving it to project storage.
- Complete project backup and restore: download the validated `ProjectBrief` as JSON, then import it as a new project with schema migration, size limits, and no overwrite of existing projects.
- Import existing `.md`/`.markdown` prompts and specifications or `.txt` notes through a two-step local preview. Review the proposed project title, extracted sections, and source text before explicitly creating a draft; canceling never writes to IndexedDB. Markdown headings become editable sections; plain text remains one editable section. Source text is preserved and is never silently converted into accepted requirements or decisions. See [Markdown import](docs/markdown-import.md) and [Plain-text import](docs/plain-text-import.md).
- Search active and archived projects locally by title or immutable original request text. Matching is trimmed and case-insensitive; the recent-update ordering and archive filter remain intact.
- A History workspace panel with read-only revision previews, side-by-side revision comparison, a safe create-copy action for any saved revision, and a timeline of Markdown, software-package, and JSON-backup outputs. Copies receive a new project ID and revision 1; the source project and history remain unchanged. History remains local to the browser profile and is deleted with its project. See [Project history](docs/project-history.md).

Projects remain local to the browser profile and origin. Clearing site data or using another browser/profile/device will not transfer them. The manual workspace supports adding brief sections, recording user-provided requirements and unconfirmed assumptions, reviewing proposal provenance/status, and seeing unresolved items without an AI provider. `PROMPT.md` is compiled from the validated project snapshot; export does not call an AI provider or transmit project content.

## Requirements

- Node.js **22.12.0 or newer**.
- npm **10.0.0 or newer**.

Vite 8 and Vitest 5 require a modern Node.js runtime. See the [Vite compatibility guidance](https://vite.dev/guide/) and [Vitest getting-started guide](https://vitest.dev/guide/).

## Local setup

```bash
git clone https://github.com/ShreyasGautam01/PromptPlanner.git
cd PromptPlanner
npm install
npm run dev
```

Vite prints the local development URL after startup.

## Available commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite development server |
| `npm run build` | Typecheck and create the production build |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run strict TypeScript project checks |
| `npm run lint` | Run ESLint |
| `npm run format` | Format application and configuration files |
| `npm run format:check` | Check formatting without modifying files |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run tests in watch mode |

## Development workflow

- Read [`SPEC.md`](SPEC.md) for product requirements and acceptance criteria.
- Read [`ARCHITECTURE.md`](ARCHITECTURE.md) for system boundaries and invariants.
- Use [`TASKS.md`](TASKS.md) as the implementation queue.
- Follow [`AGENTS.md`](AGENTS.md) when working with coding agents.
- Record significant architecture changes in [`docs/adr/`](docs/adr/).

## Planned first-release workflows

- **Create:** turn an unstructured idea into a structured prompt.
- **Deep plan:** create a detailed software-project specification through adaptive clarification.
- **Refine:** import an existing prompt, diagnose gaps, and propose reviewed improvements.

The canonical project representation is versioned structured data. Markdown and agent-facing files are compiled deterministically from validated project state. `AGENTS.md` and Agent Skills (`SKILL.md`) are optional, purpose-specific exports rather than universal output formats.

## Workspace loading and performance

The project workspace and optional analysis tools are loaded on demand. Opening the project list does not eagerly load Ollama/OpenRouter analysis, the evaluation benchmark, clarification and consistency panels, or the software-package compiler. The workspace shows local loading states while those feature chunks are fetched. This preserves the manual, no-provider path and does not change when data is saved. See [Performance and loading boundaries](docs/performance.md).

## Local revision history

PromptPlanner stores validated project snapshots and compiled-output events in browser-local IndexedDB. The History panel can inspect a past snapshot or compare two revisions to see project-field and record-level changes. Comparison is read-only; it does not restore an older snapshot, alter the current project, or call an AI provider. History remains local to the current browser profile and increases storage use as projects change. See [Project history](docs/project-history.md).

## Evaluation benchmark

The provider-driven benchmark (v5.0.0) covers twenty-two synthetic cases across all eight task categories. Run it from a project workspace after connecting Ollama or OpenRouter. The workbench records automatic validation separately from operation-specific human ratings and can export a JSON review record on demand. Nothing is written to the project or IndexedDB; hosted runs send only synthetic benchmark prompts and contexts, and may incur provider charges. See [Evaluation benchmark](docs/benchmarking.md) and [Human review rubric](docs/benchmark-review-rubric.md).

## Privacy and provider direction

Manual editing, local persistence, and exports work without an AI provider. Ollama is an optional local inference adapter; see [Ollama setup and privacy](docs/ollama-provider.md). OpenRouter is an opt-in hosted provider; see [OpenRouter setup and privacy](docs/openrouter-provider.md). Intent analysis sends only the original request plus workflow/category metadata. Gap and consistency analysis send scoped brief context. Option explanations send only the selected option, alternatives, relevant question/decision context, and directly linked accepted requirements—not the original request or full project. The complete project, unrelated references, and persistence/export metadata are not uploaded. Ollama endpoint/model preferences may be stored locally, but provider credentials are not. OpenRouter sends content to OpenRouter and an upstream model provider; read the privacy policy and upstream data policy before use.


See [Task categories and starter outlines](docs/task-starters.md) for supported categories, outline scope, and import boundaries.