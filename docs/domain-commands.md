# Domain commands and invariants

- **Status:** PP-003 implementation
- **Implementation:** `src/domain/project/project.commands.ts`
- **Tests:** `src/domain/project/project.commands.test.ts`

## Purpose

The Zod schema validates whether a project is structurally consistent. It does not define who may change its state or which transitions are legal.

Domain commands provide the controlled mutation boundary. A command takes a validated project and returns a new validated project. It never mutates the input.

## Actor model

Commands receive an explicit `DomainCommandContext`:

- `user`: an intentional user action from the application.
- `ai`: an AI/provider suggestion or operation.
- `system`: an internal operation not initiated by a user.

AI-only `proposeRequirement` creates `ai_proposed/proposed` requirements. User-only commands can accept, reject, defer or edit requirements and answer/skip/defer questions. An AI or system actor attempting those commands receives `actor_not_allowed`.

The actor context is an application-layer contract, not an authentication or security boundary against arbitrary JavaScript executing in the same browser. UI event handlers must supply `user` only in response to an intentional user interaction. Provider adapters must never forward model output as a user command.

## Requirement transitions

| Current state | Allowed user commands |
|---|---|
| proposed | accept, reject, defer |
| accepted | reject, defer |
| deferred | accept, reject |
| rejected | none |

A model-generated proposal always starts as `proposed`. Direct user requirements may be added as `user/accepted`. Approval does not rewrite provenance: an accepted AI suggestion remains traceable as AI-originated.

Editing text preserves the entity ID and captures the first pre-edit wording in `originalText`. Further edits do not overwrite that initial wording. An edit does not silently change approval status.

## Question transitions

| Current state | Allowed user commands |
|---|---|
| open | answer, skip, defer |
| answered | revise answer |
| skipped | none |
| deferred | answer, skip |

Answers are validated against the question's response type and option IDs by the complete ProjectBrief schema. A skipped question is terminal in this milestone; a future reopen command can be added as a separate, explicit operation.

## Revision and immutability rules

Every successful state-changing command:
1. validates the incoming project;
2. verifies actor permissions and the requested transition;
3. creates new arrays/objects instead of mutating existing state;
4. preserves `originalRequest` exactly;
5. increments `revision` once;
6. updates `updatedAt` using the caller-supplied clock;
7. validates the complete resulting ProjectBrief before returning it.

A no-op text edit returns the validated project unchanged and does not increment the revision. Command timestamps cannot move the project clock backwards.

## Error handling

Commands throw `DomainCommandError` with a stable code for actor violations, missing entities, invalid transitions, invalid timestamps, and revision overflow. Invalid payloads that violate the canonical schema throw Zod errors.

## Scope boundary

PP-003 does not implement UI controls, persistence, project-level workflow readiness, decision commands, or audit history. Those responsibilities remain in later tasks. A browser-local domain command is a correctness boundary for the application, not a security boundary against a user modifying their own browser runtime.
