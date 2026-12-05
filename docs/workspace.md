# Project workspace

## Navigation

The workspace provides keyboard-operable links to the overview, requirements, assumptions, open items, and each user-defined brief section. On narrow screens, the navigation becomes a horizontally scrollable row. The underlying content remains in the document and can also be reached by normal page navigation.

## Brief sections

Projects begin with no forced section template. Users add a section when it is relevant, then edit its title, body, and status. The available statuses are `not_started`, `in_progress`, `complete`, `not_applicable`, and `deferred`. Section IDs are stable; display order is append-only within the current implementation.

Section text is part of the canonical ProjectBrief and is persisted as a complete project revision. A failed save leaves the previous saved revision visible.

## Requirements

A requirement entered directly by the user is recorded as accepted and has user provenance. Future model-generated requirements use the AI proposal path and remain proposed until a user explicitly accepts, rejects, or defers them. Users may edit requirement wording; the domain command retains the first prior wording in `originalText`.

The workspace displays status and provenance independently so that, for example, an accepted AI-proposed requirement remains identifiable as AI-originated.

## Assumptions and open items

Assumptions are not requirements. A user-entered assumption starts as unconfirmed; the user may explicitly confirm, reject, or defer it. The open-items view is derived from proposed/deferred requirements, open/deferred questions, pending/deferred decisions, and unconfirmed/deferred assumptions.

An empty open-items view means no such records are currently present. It is not a claim that the project is complete or free of missing information.

## Persistence and privacy

All edits use user-only domain commands and the ProjectRepository interface. The workspace reflects new state only after IndexedDB confirms the save. The manual workflow does not call a model provider or transmit project content. Projects remain local to the browser profile and origin, subject to the storage limitations described in the README.
