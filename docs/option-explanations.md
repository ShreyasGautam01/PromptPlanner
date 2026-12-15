# Option explanations

PP-026 adds a user-invoked explanation for any listed clarification option or recorded decision option.

## How it works

Each option has an **Explain this option** action. It uses the provider/model already configured in the workspace's Analysis panel; it does not create a second provider or credential store. Ollama can be used without hosted consent. OpenRouter explanations are disabled until the user accepts the existing hosted-data disclosure.

The explanation reports:
- a plain-language explanation of the option;
- the conditions in which it fits the stated context;
- relevant trade-offs and risks;
- unknowns that should be verified;
- a qualified fit assessment and its rationale.

The fit assessment is not a decision. The user still chooses, rejects, defers, or revises options through the existing explicit workspace controls.

## Context and privacy boundary

The application sends only the question or decision statement, its relevant context, the selected option, its alternatives, and directly linked **accepted** requirements. For a recorded decision it also includes the decision status, current selection, and recorded rationale when present.

It does not send the immutable original request, project summary, project/entity identifiers, unrelated requirements, proposed/deferred/rejected requirements, unrelated questions or decisions, or persistence/export metadata.

With Ollama, the scoped request goes to the configured Ollama endpoint. A non-loopback endpoint continues to display the existing remote-endpoint warning. With OpenRouter, the same scoped context is sent to OpenRouter and its selected upstream model provider after explicit acknowledgement; upstream logging, retention, and training practices can differ, so review the provider policies before use.

## State and reliability

Explanations are held only in the option card's current UI state. They are not saved to `ProjectBrief`, IndexedDB, export history, or generated project files. They do not change project revision, answer a clarification, select an option, or approve a decision.

Requests can be cancelled. The application validates both the scoped input and structured model output, rejects malformed or truncated responses, and does not retry automatically. A provider failure leaves project data unchanged.

An explanation is contextual analysis, not proof that stated costs, performance, compatibility, or security properties are true. Unknown claims remain items to verify before committing to an implementation approach.

## Validation

The use case has unit tests for context minimization, accepted-requirement filtering, decision status/selection context, output validation, and provider failure handling. UI tests cover local provider use, OpenRouter consent, disabled states, and non-persistence. The final PP-026 CI result is recorded in the implementation pull request.
