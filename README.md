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

The repository currently contains the PP-001 application scaffold:

- React 19 + TypeScript + Vite 8 application shell.
- Strict TypeScript project configurations.
- ESLint flat configuration and Prettier formatting.
- Vitest, jsdom, and React Testing Library setup.
- A minimal GitHub Actions workflow for formatting, typechecking, linting, tests, and production build.

The application screen is deliberately a foundation placeholder. Project intake, project schema, local persistence, AI providers, clarification workflows, and exports are not implemented yet.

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

The canonical project representation will be versioned structured data. Markdown will be compiled deterministically from validated project state. `AGENTS.md` and Agent Skills (`SKILL.md`) are optional, purpose-specific exports rather than universal output formats.

## Privacy and provider direction

Manual editing and Markdown export must work without an AI provider. Ollama is the planned first inference adapter. Hosted inference through OpenRouter is planned as an opt-in integration and must disclose when project content leaves the device. No provider credentials belong in source control or persisted project data.
