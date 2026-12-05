# PromptPlanner

**Turn rough ideas into clear, reviewable, execution-ready specifications.**

PromptPlanner is a local-first prompt and specification workbench. It helps users express what they want, discover consequential gaps, understand relevant choices, approve refinements, and export portable instructions for the AI system they choose.

It is not intended to be a button that merely makes prompts longer. Its job is to improve the quality of the underlying request while preserving the user's intent and making every AI-generated assumption visible.

## Product principles

1. **User intent is authoritative.** AI suggestions never silently become requirements.
2. **Decisions before verbosity.** Ask about consequential uncertainty; do not inflate prompts with irrelevant detail.
3. **Structured source of truth.** Store projects as validated structured data; render Markdown and agent files from that data.
4. **Provider independence.** Core workflows must not depend on a particular model vendor.
5. **Local-first and cost-conscious.** Projects work without accounts or paid APIs. Users may choose local or hosted inference.
6. **Portable outputs.** Generated artifacts should work outside PromptPlanner.
7. **Recoverable workflow.** Users can edit, defer, skip, undo, and resume without losing work.

## Initial product scope

The first release focuses on three workflows:

- **Create:** turn an unstructured idea into a structured prompt.
- **Deep plan:** create a detailed software-project specification through adaptive clarification.
- **Refine:** import an existing prompt, diagnose gaps, and propose reviewed improvements.

The initial supported output is Markdown, with JSON retained as the canonical project representation. `AGENTS.md` and Agent Skills (`SKILL.md`) are optional software/agent-oriented exports, not universal output formats.

## Current status

This repository is at the specification and foundation stage. No application implementation is present yet. See:

- [`SPEC.md`](SPEC.md) — product requirements and acceptance criteria.
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — system boundaries and technical design.
- [`ROADMAP.md`](ROADMAP.md) — staged delivery plan.
- [`TASKS.md`](TASKS.md) — implementation backlog.
- [`AGENTS.md`](AGENTS.md) — persistent instructions for coding agents working in this repository.
- [`docs/adr/`](docs/adr/) — architectural decision records.

## Proposed initial stack

- React + TypeScript + Vite
- Tailwind CSS and a reusable accessible component system
- Zod for runtime validation of application and model data
- IndexedDB for local project persistence
- A provider interface for Ollama and OpenRouter
- Deterministic Markdown compilation from canonical project data
- Vitest and Testing Library for unit/component tests; Playwright for critical end-to-end flows

These are proposed choices, not implementation facts. The first implementation task should verify the current ecosystem versions and choose only the dependencies required for the first vertical slice.

## Development status

No code, dependencies, or test commands have been established. Do not assume scripts or paths exist until the initial scaffold has been created and verified.