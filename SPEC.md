# PromptPlanner — Product Specification

- **Status:** Draft for implementation planning
- **Version:** 0.1.0
- **Product:** PromptPlanner
- **Primary outcome:** Help users convert rough requests into clear, user-approved, portable specifications and prompts.

## 1. Problem statement

People often know the outcome they want but cannot fully articulate the requirements, constraints, technical choices, or quality criteria needed to achieve it. A conventional prompt enhancer tends to rewrite the request or add generic detail. That can make the output longer without making it more correct.

PromptPlanner should act as an interactive requirements analyst and decision-support tool. It should identify what is known, what is missing, which decisions matter, and what the user needs to understand before committing to a direction.

## 2. Product outcome

A user should be able to:

1. Describe an idea in ordinary language.
2. See an accurate interpretation of that idea.
3. Review missing information and consequential uncertainties.
4. Answer adaptive questions, compare alternatives, or defer decisions.
5. Approve or edit proposed wording while preserving the original statement.
6. Inspect a coherent specification and resolve contradictions.
7. Export a consolidated prompt or a multi-file specification package.
8. Continue later without losing decisions or history.

The product succeeds when the result is more faithful, less ambiguous, and more useful to a downstream AI or human—not merely longer.

## 3. Target users and initial use cases

### Primary users

- People who have an idea but lack the vocabulary to specify it.
- Developers and students planning software with AI coding assistants.
- Researchers, analysts, writers, and other knowledge workers preparing substantial tasks.
- Users who want to compare local and hosted models without tying project data to one provider.

### Initial use cases

- Turn a rough software idea into a reviewed software specification.
- Improve an existing prompt by identifying gaps and ambiguity.
- Learn the implications of architectural or implementation choices before selecting one.
- Produce a reusable prompt or agent instruction package.

### Supported task categories and starter outlines

Projects can be categorized as General, Software, Research, Writing, Data analysis, Debugging, Learning, or Business. Category is metadata supplied to model operations; it does not independently create project requirements or decisions. Software projects additionally enable the software specification-package workflow.

The intake form includes optional editable starter outlines for Research, Writing, Data analysis, Debugging, Learning, and Business. The Business brief covers the problem or opportunity, intended stakeholders, value, scope, budget and resources, timing, operations, risks, success measures, and deliverables. Applying an outline appends ordinary text to the request, preserves existing wording, and selects the matching category. Placeholders remain user-editable request text and are never elevated automatically into accepted requirements. General and Software remain available as categories without a starter outline. See [Task categories and starter outlines](docs/task-starters.md).

## 4. Product principles and invariants

- The user's original input is immutable history, not overwritten by refinements.
- Every requirement records provenance: user-provided, AI-proposed, or derived from an approved decision.
- AI-generated assumptions remain visibly unconfirmed until the user accepts them.
- The user can accept, edit, reject, skip, or defer each proposal.
- A model response is untrusted input and must be schema-validated before it changes project state.
- A provider failure must not destroy or block access to saved project data.
- The core application must remain useful in manual/no-model mode.
- Exported documents must not claim that unresolved choices are settled.

## 5. User journey

### Journey A — Create a prompt

1. User creates a project and enters a free-form request.
2. User selects a depth: Quick refinement or Deep planning. The application may suggest a mode but must allow the user to change it.
3. The system extracts a structured interpretation.
4. User reviews the interpretation and corrects misunderstandings.
5. The system proposes high-impact clarification questions.
6. User answers, edits, skips, or defers questions.
7. The system updates the structured project brief and checks for contradictions.
8. User reviews the compiled prompt.
9. User copies or downloads the output.

### Journey B — Deep software planning

The same flow adds software-specific dimensions when applicable:

- product objective, user roles, use cases, and workflows;
- functional and non-functional requirements;
- UX and information architecture;
- architecture and integration choices;
- data model and persistence;
- security and permissions;
- implementation phases and dependencies;
- testing and acceptance criteria;
- deployment, operations, and constraints.

The application must not force every section to be fully specified. It should mark sections as not applicable, unresolved, deferred, or complete.

### Journey C — Refine an existing prompt

1. User pastes an existing prompt.
2. System diagnoses ambiguity, missing context, contradictions, and untestable outcomes.
3. System proposes specific improvements with explanations.
4. User reviews changes individually or by coherent group.
5. The original prompt remains available for comparison and rollback.

## 6. Functional requirements

Priority definitions: **P0** required for the first usable release; **P1** valuable follow-on; **P2** later expansion.

### Intake and project lifecycle

- **FR-001 (P0):** Create a project from a free-form request.
- **FR-002 (P0):** Preserve the exact original request and its creation timestamp.
- **FR-003 (P0):** Let the user choose Quick refinement or Deep planning.
- **FR-004 (P0):** Support project rename, archive, delete, and resume.
- **FR-005 (P0):** Save projects locally and recover them after reload.

### Intent analysis and requirements

- **FR-010 (P0):** Convert the original request into a structured interpretation containing objective, context, audience, outcomes, constraints, preferences, exclusions, and deliverables where applicable.
- **FR-011 (P0):** Distinguish explicit user statements from AI inferences and unknowns.
- **FR-012 (P0):** Assign stable IDs to requirements and decisions.
- **FR-013 (P0):** Allow requirements to be edited, accepted, rejected, or marked deferred.
- **FR-014 (P1):** Import existing Markdown (`.md`, `.markdown`) or plain-text (`.txt`) prompts as new editable draft projects. Preserve the exact source text and never infer approved requirements or decisions from imported prose.
- **FR-015 (P1):** Before creating a project from an imported Markdown or plain-text document, show a local, non-persisted preview of the proposed title, extracted sections, and source text. Save only after explicit confirmation; canceling or replacing the preview must not change existing projects or create history records.

### Clarification and decision support

- **FR-020 (P0):** Identify missing information and rank questions by likely impact, uncertainty, and downstream dependency.
- **FR-021 (P0):** Each question may include why it matters, options, trade-offs, and a recommendation with rationale.
- **FR-022 (P0):** Support custom answer, accept recommendation, skip, and defer.
- **FR-023 (P0):** Do not require users to answer low-impact questions before generating an output.
- **FR-024 (P0):** Present relevant explanations in accessible language without hiding technical accuracy.
- **FR-025 (P1):** Allow users to request a deeper explanation of any clarification or decision option. The explanation describes fit conditions, trade-offs/risks, unknowns to verify, and a qualified fit assessment without selecting or approving the option.
- **FR-025 scope:** Explanations are on-demand, provider-backed, structured, and ephemeral. They must not update the answer, decision status, project revision, or persistence/export history. Hosted-provider use requires the existing explicit data-sharing acknowledgement.
- **FR-026 (P1):** Compare the alternatives recorded under a project decision using a side-by-side assessment of relevant criteria, strengths, drawbacks, cross-option trade-offs, and unknowns to verify. The comparison may state a qualified preference or no clear winner/insufficient context, but it must never select or approve an option or modify the decision.

### Review and consistency

- **FR-030 (P0):** Show original wording next to proposed refinements.
- **FR-031 (P0):** Require user approval before an AI-proposed refinement becomes an accepted requirement.
- **FR-032 (P0):** Detect explicit contradictions between accepted requirements and decided decisions, present linked findings as suggestions, and require a user-authored resolution or deferral action. The checker must not rewrite either side.
- **FR-033 (P0):** Keep assumptions and unresolved questions visible in the project workspace and exports.
- **FR-034 (P1):** Maintain a local, inspectable history of validated project revisions and compiled outputs. Record a read-only snapshot for each saved revision, identify the project areas changed, and associate each generated output with the exact source revision. Let users compare two saved snapshots from the same project, showing project-field changes and added, removed, or updated records. Let users create a separate active project copy from any historical snapshot; the copy receives a new project ID, fresh project-level timestamps, revision 1, no archive marker, and empty export history while preserving snapshot content and internal relationships. Historical inspection and comparison never mutate the current project; creating a copy never overwrites the source or its history. Deleting a project must delete its local history. These actions are local and do not invoke a model provider.

### AI provider integration

- **FR-040 (P0):** Define a provider-independent interface for model generation.
- **FR-041 (P0):** Support Ollama as an optional local provider.
- **FR-042 (P0):** Provide a manual/no-model mode so core workflows and exports remain available.
- **FR-043 (P1):** Support OpenRouter as a hosted provider, with model selection and clear disclosure that project content is sent to the selected provider.
- **FR-044 (P1):** Handle unavailable providers, timeouts, malformed structured output, rate limits, and cancellation without losing user data.
- **FR-045 (P1):** Allow users to inspect the selected provider and model before a request is sent.

### Specification and export

- **FR-050 (P0):** Maintain validated structured project data as the canonical source of truth.
- **FR-051 (P0):** Compile a readable `PROMPT.md` from accepted requirements, decisions, constraints, and execution instructions.
- **FR-052 (P0):** Provide copy-to-clipboard and Markdown download.
- **FR-053 (P1):** Export a multi-file ZIP containing relevant specification documents and canonical JSON.
- **FR-054 (P1):** Generate `AGENTS.md` only for repository/coding-agent instructions.
- **FR-055 (P1):** Generate an Agent Skill directory with `SKILL.md` only when the user asks for a reusable workflow/capability.
- **FR-056 (P1):** Provide a consolidated single-prompt handoff for consumer-facing AI websites.

## 7. Non-functional requirements

- **NFR-001 — Intent fidelity:** The compiler must preserve all accepted requirements and must not silently promote assumptions to confirmed requirements.
- **NFR-002 — Reliability:** Local edits must be persisted promptly; an inference error must not erase the last saved state.
- **NFR-003 — Privacy:** No account is required for local projects. No project content is transmitted unless the user explicitly invokes a configured remote provider or an explicitly disclosed future service.
- **NFR-004 — Security:** Do not persist provider secrets in localStorage or IndexedDB. Do not embed provider keys in source code. Treat model output, imported files, and references as untrusted data.
- **NFR-005 — Accessibility:** Core flows should be keyboard-operable, have visible focus, semantic labels, and sufficient contrast.
- **NFR-006 — Responsiveness:** The core workflow must be usable on desktop and tablet widths; a simplified mobile layout should remain functional.
- **NFR-007 — Maintainability:** Domain types, workflow orchestration, providers, presentation, persistence, and export must be separated.
- **NFR-008 — Portability:** Markdown and JSON exports must be usable without PromptPlanner.
- **NFR-009 — Cost control:** No mandatory paid API, hosted inference, or cloud database.
- **NFR-010 — Transparency:** Show when a recommendation is AI-generated, the selected model/provider, and unresolved decisions.

## 8. User experience requirements

### Main workspace

Use a responsive workspace with:

- project and section navigation;
- central review/question/editor area;
- a live specification preview that can collapse on narrow screens.

Do not make the preview compete with the active question. Use a single primary action per step and keep secondary actions visually quieter.

### Clarification card

A question may contain:

- question text;
- short explanation of why it matters;
- options with plain-language descriptions;
- trade-offs and costs/complexity implications where relevant;
- recommended option and rationale, if the model can justify one;
- custom answer field;
- actions: choose, edit answer, skip, defer, or explain further.

The system should batch related low-risk questions when doing so reduces friction, but ask one question at a time when decisions are interdependent or need explanation.

### Review card

Show original text, proposed text, rationale, provenance, and approval controls. Never overwrite the original statement.

## 9. Canonical data model

The application stores a versioned `ProjectBrief` rather than using Markdown as its internal state. The first schema should include:

- `schemaVersion`
- project metadata and original request
- selected workflow and task category
- sections
- requirements with stable IDs, provenance, and status
- questions with options and status
- decisions and selected options
- assumptions and unresolved items
- references
- revision/export metadata

Detailed TypeScript/Zod definitions will be created during the implementation foundation. Keep the schema serializable and provider-independent. See Architecture for invariants.

## 10. AI orchestration contracts

Do not use one unconstrained call to generate a giant final document. Implement separate operations:

1. `analyzeIntent`: original request → structured interpretation.
2. `identifyGaps`: current brief → prioritized clarification questions and consequential unanswered gaps.
3. `explainOptions`: one selected clarification/decision option plus its alternatives, question/decision context, and directly linked accepted requirements → plain-language explanation, fit conditions, trade-offs/risks, unknowns to verify, and a qualified fit assessment. Do not send the immutable original request, project summary, unrelated project records, or proposed/unapproved requirements. The response is ephemeral and never selects or approves the option.
4. `proposeRefinement`: source statement → proposed wording, rationale, and preserved meaning.
5. `checkConsistency`: scoped brief → explicit contradictions between accepted requirements and decided decisions, each linked to the source entities. Findings are suggestions until the user saves and resolves or defers them.
6. `compileReview`: accepted brief → final readiness report (the actual Markdown rendering remains deterministic code).

Each operation must have a versioned schema. Validate all model output before applying it. On validation failure, retry at most a bounded number of times with a repair instruction, then show a recoverable error and retain the last valid project state.

The model may propose edits, but only user actions can change proposal status to accepted.

## 11. Export requirements

### Single-file export

`PROMPT.md` should contain only relevant sections and include:

1. Objective and context.
2. Target audience/users where relevant.
3. Accepted requirements.
4. Approved decisions and rationale.
5. Constraints and exclusions.
6. Execution approach and expected deliverables.
7. Acceptance criteria.
8. Unresolved questions and assumptions, explicitly labelled.
9. References supplied or approved by the user.

### Multi-file export

A software project package may include:

- `PROMPT.md` — downstream execution instructions;
- `SPECIFICATION.md` — detailed requirements and design;
- `DECISIONS.md` — approved decisions and rationale;
- `ACCEPTANCE.md` — testable acceptance criteria;
- `TASKS.md` — implementation breakdown;
- `AGENTS.md` — persistent repository instructions, only when applicable;
- `brief.json` — canonical structured state.

A skill export is a separate, user-selected artifact and must follow the Agent Skills format. Do not generate filler files or empty headings.

## 12. Out of scope for the first usable release

- User accounts and cloud synchronization.
- Team collaboration and permissions.
- Billing, subscriptions, and paid API proxying.
- Automatic interaction or submission on ChatGPT/Gemini/other consumer AI websites.
- Autonomous code execution, repository modification, or deployment.
- Retrieval-augmented generation across arbitrary external sources.
- Domain-specific knowledge bases for every possible task category.
- Native desktop packaging and browser extension.

## 13. Acceptance criteria for the first usable release

A release candidate is acceptable when all of the following are true:

1. A user can create a project from an unstructured request without configuring an AI provider.
2. The original request survives edits and reloads unchanged.
3. The application can represent explicit facts, AI proposals, assumptions, and unknowns separately.
4. A clarification can be answered, customized, skipped, or deferred.
5. An AI proposal cannot become accepted without an explicit user action.
6. The user can edit the proposed requirement wording while preserving the original wording.
7. A project can be reloaded from local persistence without losing accepted decisions.
8. A valid `PROMPT.md` can be compiled from the structured project state.
9. Unresolved items are clearly labelled in the export.
10. Copy and Markdown download work.
11. A provider failure does not corrupt the project or block manual editing/export.
12. Automated tests cover the critical invariants above.

## 14. Product metrics to evaluate later

Do not optimize for prompt length or number of questions. Evaluate:

- accepted requirement preservation;
- proportion of important ambiguities identified;
- relevance of clarification questions;
- rate of AI assumptions rejected or corrected;
- contradiction detection precision;
- user completion and abandonment by stage;
- downstream task success when exported prompts are tested with representative tasks.

Use a small human-reviewed benchmark before making claims that PromptPlanner improves downstream AI performance.