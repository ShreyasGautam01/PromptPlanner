# ADR-0003: Provider-independent AI integration

- **Status:** Accepted for initial release
- **Date:** 2026-12-05

## Context

PromptPlanner may use local inference, hosted APIs, or no model. Model availability, output quality, pricing, and terms can change. The core workflow must not depend on one vendor.

## Decision

Define a provider-neutral interface and operation-specific input/output schemas. Implement Ollama first. Keep OpenRouter as a later adapter. Implement a fake provider for tests and manual/no-model workflows.

## Consequences

### Positive
- Provider can be changed without changing domain data.
- Tests can be deterministic.
- Local and hosted models can be evaluated against the same contracts.

### Trade-offs
- Providers differ in structured-output and streaming capabilities.
- Some operations may need provider-specific adaptation or reduced capability.
- The abstraction must remain small; avoid building a generic AI framework.
