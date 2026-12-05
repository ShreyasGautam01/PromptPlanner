# Instructions for coding agents

## Project objective

Build PromptPlanner, a local-first workbench that converts rough requests into clear, user-reviewed specifications and portable AI instructions. Read `README.md`, `SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md`, and the relevant task in `TASKS.md` before making substantial changes.

## Authority and source of truth

- `SPEC.md` defines product requirements and acceptance criteria.
- `ARCHITECTURE.md` defines system boundaries and invariants.
- `TASKS.md` defines the current implementation backlog.
- If these files conflict, do not silently choose one. Explain the conflict and propose a documented resolution.
- User-approved requirements are authoritative; AI-generated assumptions are not.

## Engineering rules

- Use TypeScript strict mode.
- Keep domain logic independent of React, persistence adapters, and model providers.
- Validate all untrusted data at boundaries, especially imported JSON and model output.
- Treat model output as proposals. Never silently mark AI-generated requirements as accepted.
- Preserve the original user request unchanged.
- Keep project data provider-independent and serializable.
- Generate Markdown deterministically from canonical structured data; do not ask an LLM to format final exports.
- Keep provider credentials out of localStorage, IndexedDB, source control, logs, and exports.
- Do not transmit project content unless the user has explicitly invoked a configured hosted provider and has been informed.
- Provide a manual/no-model path for essential workflows.
- Prefer small, reviewable vertical slices over large rewrites or speculative abstractions.
- Add tests for domain invariants and user-visible behavior when changing them.
- Handle loading, empty, error, offline, and cancellation states.
- Follow accessible semantic HTML and keyboard interaction patterns.

## Scope discipline

- Implement only the task requested and its necessary dependencies.
- Do not add authentication, billing, cloud synchronization, autonomous code execution, or automatic consumer-site browser control unless explicitly requested and specified.
- Do not add a framework/library solely because it is fashionable; explain why it is needed.
- Do not introduce provider-specific types into the canonical project schema.

## Git and change safety

- Never merge, push, reset, rebase, discard user changes, or rewrite history without explicit authorization.
- Do not create commits unless explicitly authorized.
- Before modifying existing files, inspect their current contents and preserve unrelated work.
- Report files changed, commands run, test results, and known limitations.

## Completion standard

A task is complete only when its acceptance criteria are met, relevant checks have actually been run, and documentation is updated where behavior or architecture changed. Never claim tests passed if they were not run.