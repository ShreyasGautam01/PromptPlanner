# Evaluation benchmark

PP-025 expands the provider-driven benchmark to seventeen synthetic cases across all eight supported task categories. It is intended to make model behavior observable and comparable on a fixed set of tasks—not to certify that a model is generally reliable.

## What is evaluated

The versioned v4.0.0 case set contains seventeen cases:

| Operation | Cases | Coverage |
|---|---:|---|
| Intent analysis | 7 | Software, learning, writing, research, debugging, general planning, and business; explicit exclusions, prerequisite boundaries, diagnostic uncertainty, and hard-limit versus preference handling. |
| Gap analysis | 5 | Software event registration, data-analysis definitions, business staffing trade-offs, debugging evidence, and research evaluation design; answered and intentionally skipped questions are included to test repetition discipline. |
| Consistency check | 5 | Requirement-decision conflict, requirement-requirement conflict, and three negative controls covering research evidence, offline/deferred synchronization, and actor/resource-scoped permissions. |

The suite spans all eight ProjectBrief task categories: general, software, research, writing, data analysis, debugging, learning, and business. PP-025 adds a business-intent case that distinguishes a hard budget ceiling and fixed operating window from a softer reuse preference; a research gap case with both an answered benchmark selection and an intentionally skipped segmentation question; and a permission-scope negative control where administrators manage workspace access while members edit only their own profile preferences. All previous PP-016 through PP-023 case IDs remain stable. The report records `benchmarkVersion` and the task category for each result; do not compare different suite versions as if they used the same case set.

Cases use synthetic project data and stable entity IDs. The criteria attached to each case are prompts for human review, not machine-scored semantic assertions. The research-policy, offline-access/deferred-sync, and role-scoped-permissions cases are negative controls: the expected human-reviewed behavior is to return no contradiction findings.

## Run the benchmark

Open a project workspace, configure a provider in the AI analysis controls, check its connection, and select a model. The Evaluation workbench reuses that in-memory provider session. Select **Run full benchmark** to execute the seventeen synthetic cases sequentially. The workbench shows case progress, supports cancellation, and retains completed cases from a cancelled run.

OpenRouter requires a separate acknowledgement in the workbench because evaluation sends the benchmark's synthetic prompts and synthetic project contexts to OpenRouter and its selected upstream provider. The currently open project is not included. Hosted runs may incur charges; the runner does not estimate cost. A full v4.0.0 run makes seventeen generation requests and does not retry failures automatically. Cancellation stops later cases, but cannot guarantee an already-started upstream request or charge is stopped.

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

The PP-018 workbench and cancellation flow are covered by automated tests using a deterministic fake provider. PP-023 derives the displayed suite version, request count, and cancellation total from the same benchmark metadata as the runner, so these labels cannot drift when cases are added. PP-025 extends runner tests to verify that both answered and intentionally skipped clarifications are carried into the scoped gap-analysis context. The PP-025 PR records the final documentation-inclusive CI result. These tests validate the UI and orchestration behavior; they do not evaluate the semantic quality of a real model.

## Limits of v4.0.0

- Seventeen carefully selected cases are still a small, curated benchmark, not a statistically representative sample.
- Semantic relevance, intent fidelity, completeness, and contradiction precision require human judgment.
- One run does not measure output variance; repeat runs before making comparative claims.
- Token counts are provider-reported and may be unavailable or not directly comparable across vendors.
- The runner measures latency around the provider call; it does not estimate monetary cost.
- The interface is a local browser workflow. Reports and ratings are not automatically persisted; download the JSON review record before clearing results or leaving the workspace.

Do not claim that PromptPlanner improves downstream task success based only on these checks. A larger human-reviewed set and downstream-task experiments are required for that claim.
