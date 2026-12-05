# ADR-0005: Do not automate consumer AI websites in the initial release

- **Status:** Accepted for initial release
- **Date:** 2026-12-05

## Context

Users may have subscriptions to consumer AI websites, but those subscriptions are not the same as developer API access. Automatically typing into and submitting forms on third-party websites is brittle and depends on changing UI behavior, authentication state, and website policies.

## Decision

The initial integration is a user-controlled handoff: compile the prompt, copy it, and optionally open the selected AI website. The user reviews and pastes/submits it. Consider a browser extension only after validating demand and reviewing platform rules.

## Consequences

- No brittle selectors or unattended submission.
- User remains in control of what is sent.
- There is a small manual copy/paste step.
