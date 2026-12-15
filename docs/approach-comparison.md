# Implementation approach comparison

PromptPlanner can compare the implementation approaches already recorded under one project decision. The comparison is an analysis aid, not a decision command.

## What is compared

The provider receives the decision question and context, every listed option with its supplied description, advantages, disadvantages, and optional cost/complexity facts, plus requirements directly linked to the decision that are already accepted. A requirement-side \`decisionId\` relationship is also respected.

The original user request, project summary, IDs, unrelated project records, references, and proposed/deferred/rejected requirements are excluded. Each option receives a synthetic \`option-##\` key for matching structured output to the displayed option without sending internal entity IDs.

## Output

The result contains:
- A side-by-side assessment of every option against each decision criterion, with importance attached to each criterion.
- A concise option summary with strengths, drawbacks, fit assessment, and rationale.
- Cross-option trade-offs and unknowns that should be verified.
- A qualified preference, no clear winner, or insufficient-context outcome, including confidence and rationale.

The use case validates that each criterion assesses every supplied option exactly once and that every option has exactly one summary. A recommendation may reference only an option in the decision. Incomplete or contradictory structured output is rejected.

## Trust and persistence boundaries

All decision text is untrusted input to the model. The comparison must distinguish supplied facts from inference and must not invent benchmarks, prices, performance, compatibility, security guarantees, or implementation details.

A preferred option is analytical guidance only. It does not select the option, approve it, change the decision status, revise the project, or enter persistence/export history. The comparison remains ephemeral in the workspace and is cleared when its source decision/context or provider session changes. In-flight requests are cancellable.

The comparison reuses the provider/model session configured in Analysis. Local Ollama use requires no hosted-data acknowledgement. OpenRouter requires the same explicit hosted-data acknowledgement used by the other provider-backed project analysis actions. Hosted use sends the scoped decision context to OpenRouter and its selected upstream model provider; review the relevant privacy policies before transmitting sensitive content.

No provider means the manual decision workspace remains usable; the comparison action is simply disabled.
