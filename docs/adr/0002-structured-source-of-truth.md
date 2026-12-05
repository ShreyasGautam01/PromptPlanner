# ADR-0002: Structured project data is canonical; Markdown is compiled output

- **Status:** Accepted for initial release
- **Date:** 2026-12-05

## Context

Markdown is portable and human-readable, but editing a single giant Markdown document as the only application state makes it difficult to track provenance, approval status, stable requirement IDs, unresolved questions, and revision history.

## Decision

Store a versioned, validated structured `ProjectBrief` as canonical project state. Compile `PROMPT.md` and other exports deterministically from a snapshot of this state. Use Markdown as an import/export and review format, not as the internal database.

## Consequences

### Positive
- Stable IDs and explicit provenance/status fields.
- Reliable filtering and workflow behavior.
- Deterministic exports and testable compilation.
- Easier future support for multiple output formats.

### Trade-offs
- Schema design and migration logic are required.
- Markdown import needs parsing and review rather than being treated as lossless canonical state.
