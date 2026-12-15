# Plain-text prompt import

PP-024 allows a plain-text prompt or note to become a new PromptPlanner draft project without a model call.

## Input boundary

The project home accepts `.txt` files up to 1 MiB. The decoded text must fit the `ProjectBrief.originalRequest` limit of 100,000 JavaScript characters. Empty content and unsupported file extensions are rejected before a project is saved.

Import runs in the browser. It reads the selected file locally and does not upload it, call Ollama/OpenRouter, execute content, or interpret the text as markup.

## What becomes project data

The complete decoded text is retained in `originalRequest`. The project title is derived from the filename without its `.txt` extension.

Plain text becomes one editable brief section. Lines such as `# Heading`, `## Requirements`, YAML frontmatter, or code-like text are preserved as ordinary content; they do not create nested sections or receive special meaning. If the text exceeds the 50,000-character section-body limit, it is split into continuation sections while preserving the complete source text.

## What import deliberately does not infer

Text is not converted into accepted requirements, decisions, assumptions, clarification answers, or references. Those collections remain empty. The section starts as `in_progress` with agent export purpose `none`.

A plain-text file may contain requests, examples, alternatives, quoted material, or obsolete notes. Its content is therefore an editable starting point, not evidence that every statement is an approved project constraint.

## Project lifecycle

Import creates a new project ID, revision 1, and fresh creation/update timestamps. It does not overwrite an existing project. The file is not transmitted to a model provider or remote service. After parsing, the project home previews the proposed filename-derived title, the single editable section, and a bounded excerpt of the original text. This staged preview is not persisted. The project is saved only after the user selects **Create draft project** and the imported object passes the current strict `ProjectBrief` schema. Canceling leaves the repository unchanged.

## Validation

The importer has unit coverage for exact source preservation, filename-derived titles, heading-looking plain text, section limits, empty/oversized inputs, and import metadata. The App integration test verifies local persistence and that no requirements or decisions are inferred. The final PP-024 CI result is recorded in the implementation pull request.


## Preview before creation (PP-033)

Selecting a plain-text file creates an in-memory import candidate and displays the proposed title, section count, content excerpt, and a bounded source preview. No project is saved while the preview is open. The user can confirm creation, select another document, or cancel without changing existing projects.
