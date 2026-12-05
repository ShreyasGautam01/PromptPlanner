# ADR-0001: Local-first application and persistence

- **Status:** Accepted for initial release
- **Date:** 2026-12-05

## Context

PromptPlanner should be usable without a paid API, account, or mandatory hosted backend. User prompts and project specifications may contain private information. The initial product needs to minimize operational cost and backend complexity.

## Decision

Build the initial application as a browser-based client with IndexedDB persistence. Keep manual editing and export independent from AI provider availability. Consider cloud synchronization only after the core workflow is validated and a privacy/security model is specified.

## Consequences

### Positive
- No mandatory hosted database or authentication.
- Project content stays in the browser unless the user invokes a remote provider.
- Lower infrastructure and maintenance burden.
- Core workflow can work offline after the application assets are available, subject to browser storage availability.

### Trade-offs
- Projects are tied to a browser profile/device unless exported.
- Clearing site data can remove local projects.
- Cross-device sync and collaboration are deferred.
- Browser storage is not an encrypted secrets vault.
