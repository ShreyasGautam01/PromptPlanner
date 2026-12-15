# Performance and loading boundaries

## Why the workspace is split

PromptPlanner's project list and manual project editing do not require model providers or evaluation tooling. Those are optional capabilities and should not be downloaded as part of the initial application entry.

## Lazy-loaded boundaries

- Opening a project loads the ProjectWorkspace chunk.
- Intent analysis loads separately; that chunk owns the Ollama and OpenRouter adapters used by the analysis panel.
- The evaluation workbench and its synthetic benchmark cases load separately.
- Clarification and consistency panels load independently.
- The software-specification ZIP compiler loads only for software-category projects.
- Each panel has its own accessible loading state. The manual project data and IndexedDB repository remain in the application layer.

## Invariants

Lazy loading changes when JavaScript is fetched, not what the application does. It must not mutate project state, delay saves, trigger a provider call, or transfer project content. Opening an optional panel is the only reason its chunk should be needed.

## Bundle measurement

The PP-030 production build emitted a single JavaScript entry chunk of 572.01 kB (159.71 kB gzip), crossing Vite's 500 kB advisory threshold. PP-031 records the new entry and feature chunk sizes in TASKS.md and ROADMAP.md after CI. Vite's warning is advisory; it is not an application error.
