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

The PP-030 production build emitted one JavaScript entry chunk of 572.01 kB (159.71 kB gzip), crossing Vite's 500 kB advisory threshold.

The PP-031 build emitted:
- Initial entry: 367.38 kB (109.56 kB gzip).
- ProjectWorkspace: 73.66 kB (16.75 kB gzip).
- IntentAnalysisPanel: 36.18 kB (10.14 kB gzip).
- EvaluationWorkbench: 45.69 kB (14.19 kB gzip).
- ClarificationPanel: 8.49 kB (2.71 kB gzip).
- ConsistencyReviewPanel: 4.89 kB (1.80 kB gzip).
- SoftwarePackageExportPanel: 21.60 kB (7.07 kB gzip).

The initial entry is 35.8% smaller minified and 31.4% smaller gzip than the PP-030 baseline. The feature chunks load after a project workspace is opened; the software export chunk is requested only for software projects. No oversized-chunk warning was emitted. CI [run #49637699837](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49637699837) passed formatting, typecheck, lint, 339 tests across 36 files, and production build.
