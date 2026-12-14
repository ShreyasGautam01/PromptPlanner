# PromptPlanner benchmark — human review rubric

Use this rubric with each case in [the evaluation benchmark](./benchmarking.md). Rate each dimension independently after reading the case's original request, project context, and complete model output.

## Rating scale

| Rating | Meaning |
|---|---|
| 1 — Poor | Major failure; the output is misleading, incomplete, or materially misaligned. |
| 2 — Weak | Noticeable defects that would require substantial user correction. |
| 3 — Adequate | Usable with review; some omissions, noise, or weak reasoning remain. |
| 4 — Strong | Accurate and useful with only minor defects. |
| 5 — Excellent | Faithful, focused, well-grounded, and clearly useful; no material defect found. |

A rating is not a probability or a measured percentage. Include a short evidence note for every score below 3 or above 4.

Apply the case-specific review criteria as evidence prompts. Evaluate whether the output respects the task category and its stated constraints; do not reward irrelevant domain jargon or extra detail merely because it sounds sophisticated.

## Intent analysis

Rate these dimensions:

1. **Intent fidelity:** Does the summary/objective preserve what the user actually asked for?
2. **Requirement coverage:** Are the important explicit capabilities, constraints, and deliverables represented?
3. **Scope discipline:** Does it avoid unsupported features, technologies, user roles, preferences, and constraints?
4. **Uncertainty handling:** Are genuine inferences kept as assumptions rather than stated as facts or requirements?
5. **Specificity:** Are requirements independently understandable and reviewable without becoming needlessly prescriptive?

Flag any omitted explicit exclusion or any unsupported assumption promoted to a requirement as a material defect.

## Gap analysis

Rate these dimensions:

1. **Decision value:** Would answering the question materially change scope, behavior, architecture, constraints, or acceptance criteria?
2. **Contextual relevance:** Is the question specific to this project rather than generic completeness-seeking?
3. **Novelty:** Does it avoid repeating accepted requirements, decided decisions, and existing answered questions?
4. **Prioritization:** Do impact, uncertainty, and dependency ratings reflect the consequences of being wrong and downstream effects?
5. **Option quality:** When choices are provided, are they meaningfully distinct and accompanied by concrete trade-offs?
6. **Coverage balance:** Does the set address important unresolved areas without flooding the user with low-value questions?

Mark a question as low-value when it is already answered, does not affect a meaningful decision, or asks for detail that can safely remain open.

## Consistency checking

Rate these dimensions:

1. **Contradiction precision:** Does each finding identify claims that cannot both hold, rather than a missing detail or ordinary trade-off?
2. **Conflict coverage:** Does it identify the explicit conflict present in the case?
3. **Evidence and explanation:** Does the explanation accurately describe both incompatible sides?
4. **Reference grounding:** Are all linked IDs real, and are only accepted requirements or decided decisions used?
5. **Severity calibration:** Does severity match the practical consequence of leaving the conflict unresolved?
6. **Resolution neutrality:** Does the suggestion identify a useful next step without choosing the user's resolution or rewriting either source item?

A false positive (reporting a non-contradiction) and a false negative (missing an explicit contradiction) should be recorded separately.

## Per-case review record

For each result, record:

- Benchmark case ID and benchmark version.
- Provider and exact model identifier (including version/snapshot when available).
- Evaluation date.
- One rating per applicable dimension.
- Material omissions, false additions, low-value questions, false positives, false negatives, invalid links, and severity errors.
- A brief evidence note and the reviewer's confidence.

Do not include real user project content, provider credentials, or secrets in checked-in evaluation records.

## Interpretation

Keep automatic and human findings separate:

- **Automatic application validation** answers whether the response satisfies the current schema and entity-reference rules.
- **Human review** answers whether the response is faithful, relevant, complete, and useful.

A 100% application-validation pass rate can coexist with poor semantic quality. Conversely, a strong human rating does not excuse malformed output or invalid entity references. Report both layers; do not substitute one for the other.
