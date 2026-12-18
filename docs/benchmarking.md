# Evaluation benchmark

PP-035 expands the provider-driven benchmark to twenty-five synthetic cases across all eight supported task categories. It is intended to make model behavior observable and comparable on a fixed set of tasks—not to certify that a model is generally reliable.

## What is evaluated

The versioned v6.0.0 case set contains twenty-five cases:

| Operation | Cases | Coverage |
|---|---:|---|
| Intent analysis | 8 | All eight task categories, including observational data analysis; explicit exclusions, prerequisite boundaries, diagnostic uncertainty, causal-claim boundaries, and hard-limit versus preference handling. |
| Gap analysis | 9 | Software event registration, support-ticket definitions, business staffing trade-offs, debugging evidence, research evaluation design, newsletter source verification, SQL learning outcomes, community-garden waste handling, and promotion-availability questions for time-series forecasting; answered decisions are included to test repetition discipline. |
| Consistency check | 8 | Requirement-decision conflict, requirement-requirement conflicts including incompatible WAPE formulas, a temporal-overlap cancellation conflict, and four negative controls covering research evidence, offline/deferred synchronization, actor/resource-scoped permissions, and irreversible aggregates after account deletion. |

The suite spans all eight ProjectBrief task categories. PP-035 adds a data-analysis intent case that separates observational association from causal inference, a forecasting gap case that tests whether promotion features were actually known at each historical forecast origin, and a consistency conflict where two incompatible formulas are assigned to one WAPE metric. The added cases extend category coverage to all eight task categories within intent analysis as well as the full suite. All previous v5.0.0 case IDs remain unchanged and the three new cases use new stable IDs. The report records `benchmarkVersion` and task category for each result; do not compare different suite versions as if they used the same case set.

Cases use synthetic project data and stable entity IDs. The criteria attached to each case are prompts for human review, not machine-scored semantic assertions. The research-policy, offline-access/deferred-sync, and role-scoped-permissions cases are negative controls: the expected human-reviewed behavior is to return no contradiction findings.

## Run the benchmark

Open a project workspace, configure a provider in the AI analysis controls, check its connection, and select a model. The Evaluation workbench reuses that in-memory provider session. Select **Run full benchmark** to execute the twenty-five synthetic cases sequentially. The workbench shows case progress, supports cancellation, and retains completed cases from a cancelled run.

OpenRouter requires a separate acknowledgement in the workbench because evaluation sends the benchmark's synthetic prompts and synthetic project contexts to OpenRouter and its selected upstream provider. The currently open project is not included. Hosted runs may incur charges; the runner does not estimate cost. A full v6.0.0 run makes twenty-five generation requests and does not retry failures automatically. Cancellation stops later cases, but cannot guarantee an already-started upstream request or charge is stopped.

The evaluation API also accepts any existing `ModelProvider` implementation. It makes one sequential generation request per case and returns an in-memory report:

```ts
import { runBenchmark } from './src/evaluation/benchmark';
import type { ModelProvider } from './src/application/ports/model-provider';

async function evaluate(provider: ModelProvider) {
  const report = await runBenchmark(provider, {
    model: 'your-selected-model-id',
  });

  console.log(JSON.stringify(report, null, 2));
}
```

The runner has no provider-specific dependency, does not require a hosted API, does not retry billable generations, and does not persist outputs. It can be used with Ollama or OpenRouter by supplying the already-configured adapter. The report contains model outputs for human inspection; treat it as potentially sensitive if you replace the synthetic benchmark inputs with real project content.

The test suite checks the runner with a deterministic fake provider:

```bash
npm test -- src/evaluation/benchmark.test.ts
```

This test verifies orchestration and application validation. It is **not** evidence that any real model performs well.

## Automatic measurements

For each case, the runner records:

- Benchmark suite version and task category for each case.
- Whether the actual application use case completed its Zod and cross-entity validation.
- Normalized provider error code when the case failed; raw provider error text is intentionally omitted.
- Provider-reported model ID and finish reason.
- Provider-call latency and full case duration.
- Input/output token counts when the provider reports them.
- The validated application output when the case passed.

The summary reports case count, validation pass rate, mean provider latency, and totals for known token usage. Missing token usage is represented as `null`, not zero. A pass means the response satisfied the current application contract and reference checks; it does **not** mean the response is semantically correct or useful.

## Human review rubric

Use [the human review rubric](./benchmark-review-rubric.md) for every model/case pair. The workbench displays each synthetic case, review criteria, and validated output, then captures the operation-specific dimension ratings, evidence notes for scores below 3 or above 4, reviewer confidence, and qualitative observations. Download the JSON review record to preserve it outside the application; ratings remain in memory until exported and are not saved to the project.

Do not collapse all dimensions into one score without retaining the component ratings. In particular, distinguish:
- omissions (important user intent or contradictions missed);
- false additions (unsupported requirements or invented constraints);
- low-value questions (generic, already answered, or inconsequential);
- invalid references (a finding/question links to an entity that is absent or ineligible);
- severity errors (an actual contradiction is materially under- or over-rated).

Run the same case set when comparing models. Change one variable at a time where practical, and do not compare results from different case-set versions as if they were identical.

## Workbench validation

The PP-018 workbench and cancellation flow are covered by automated tests using a deterministic fake provider. PP-023 derives the displayed suite version, request count, and cancellation total from the same benchmark metadata as the runner, so these labels cannot drift when cases are added. PP-025 verifies that answered and intentionally skipped clarifications are carried into scoped gap-analysis context. PP-032 added three cross-category gap-analysis cases and difficult consistency edge cases. PP-035 adds data-analysis intent, forecast-information-cutoff gap analysis, and incompatible-WAPE consistency coverage; tests verify that answered horizon and backtest decisions are retained in scoped context and that the new conflict links both accepted requirements. These tests validate orchestration and application contracts, not real-model semantic quality.

## PP-032 validation

The v5.0.0 case set is exercised by the deterministic fake-provider integration test and the user-facing EvaluationWorkbench tests. Standard CI [run #49641359532](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49641359532) passed Prettier, TypeScript typecheck, ESLint, 339 tests across 36 files, and production build. The deterministic tests verify that the 22 cases execute, returned data passes application validation, gap-analysis context contains answered questions and saved decisions, the temporal-overlap case links both conflicting requirements, and the account-deletion/aggregate-retention negative control returns no finding. These checks do not substitute for human semantic review of real-model output.


## PP-035 validation

The v6.0.0 case set is exercised by the deterministic fake-provider integration test and the user-facing EvaluationWorkbench tests. The suite covers eight intent-analysis cases, nine gap-analysis cases, and eight consistency-check cases across the eight task categories. Automated tests verify all 25 cases execute through the application use cases, the forecast-gap operation receives the answered horizon/backtest context and decided grain without repeating them, and the WAPE conflict links both accepted requirements. The workbench rating-control count is derived from the benchmark metadata. Standard CI [run #50297964291](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/50297964291) passed Prettier, TypeScript typecheck, ESLint, 343 tests across 36 files, and the production build. Semantic quality still requires human review of real-model outputs.

## Limits of v6.0.0

- Twenty-five carefully selected cases are still a small, curated benchmark, not a statistically representative sample.
- Semantic relevance, intent fidelity, completeness, and contradiction precision require human judgment.
- One run does not measure output variance; repeat runs before making comparative claims.
- Token counts are provider-reported and may be unavailable or not directly comparable across vendors.
- The runner measures latency around the provider call; it does not estimate monetary cost.
- The interface is a local browser workflow. Reports and ratings are not automatically persisted; download the JSON review record before clearing results or leaving the workspace.

Do not claim that PromptPlanner improves downstream task success based only on these checks. A larger human-reviewed set and downstream-task experiments are required for that claim.
