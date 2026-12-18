# Task categories and starter outlines

## Categories

Every project can be tagged with one of the categories already supported by the versioned ProjectBrief model:

- General task / prompt
- Software project
- Research
- Writing
- Data analysis
- Debugging
- Learning
- Business

The selected category is project metadata included in AI intent-analysis context. Choosing a category does not create requirements, decisions, assumptions, or other project records. Software projects additionally expose the software specification-package workflow.

## Starter outlines

The intake form provides optional editable outlines for six categories:

| Category | Outline | Main dimensions |
|---|---|---|
| Research | Research plan | Question, context, scope, sources, output, evidence quality |
| Writing | Writing brief | Message, audience, format, tone, key points, exclusions |
| Data analysis | Data analysis plan | Dataset, questions, variables, quality, methods, outputs, validation |
| Debugging | Debugging report | Expected/actual behavior, reproduction, logs, environment, recent changes |
| Learning | Learning plan | Topic, current familiarity, outcome, prerequisites, practice, checks |\n| Business | Business brief | Problem/opportunity, audience, value, scope, budget/resources, timing, operations, risks, success measures, deliverables |

Choose an outline and explicitly select **Add to request**. The outline is appended to the existing text; it never replaces or trims the user's wording. Applying it also selects the corresponding project category. The combined text remains editable in the request field.

## Boundaries

- An outline is ordinary text in the originalRequest field, not a separate persisted template object.
- Placeholder text is not treated as a user-approved requirement.
- The project starts with empty requirements, decisions, assumptions, questions, and sections, as with any other manually created project.
- No model call is made when an outline is selected or appended.
- The 100,000-character request limit applies to the combined text. An outline that would exceed the limit is rejected without changing the current request or category.
- General and Software remain valid categories without a starter outline. Business has an optional Business brief; all categories can still be used with a blank request.
