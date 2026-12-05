# ADR-0004: Agent conventions are export formats, not the canonical project model

- **Status:** Accepted for initial release
- **Date:** 2026-12-05

## Context

`PROMPT.md`, `AGENTS.md`, and Agent Skills `SKILL.md` solve different problems. A task prompt is a one-time execution request; `AGENTS.md` provides repository-level coding-agent guidance; a Skill packages a reusable capability/workflow.

## Decision

Maintain a provider- and format-independent project brief. Generate `PROMPT.md` as the primary task output. Generate `AGENTS.md` only for repository-specific coding instructions and a `SKILL.md` package only when the user explicitly wants a reusable workflow.

## Consequences

- Avoids forcing every output into an agent-specific convention.
- Keeps exports portable and purpose-specific.
- Requires format-specific validation for optional exports.
