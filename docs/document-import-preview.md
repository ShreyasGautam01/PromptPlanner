# Document import preview

PromptPlanner supports staged imports of Markdown (`.md`, `.markdown`) and plain-text (`.txt`) files. Selecting a file parses it locally and creates an in-memory candidate; it does not immediately save a project.

## Preview content

The preview shows:
- The file name and detected import format.
- The proposed project title.
- The number of editable sections and a list of extracted section headings with short content excerpts.
- A bounded preview of the source text (up to 1,200 characters).

Markdown headings are used to derive sections. Plain text remains one editable section, and heading-like characters are not interpreted. The complete decoded source remains in the project's immutable `originalRequest` after confirmation.

## Confirmation boundary

The preview exposes two explicit actions:
- **Create draft project:** save the validated candidate as a new project with a new ID, revision 1, fresh timestamps, and its initial revision-history snapshot.
- **Cancel import:** discard the in-memory candidate. No project or history record is written.

Choosing another file replaces the prior candidate. Unsupported extensions, empty/oversized inputs, and invalid project data are rejected without saving. Existing projects are never overwritten.

## Trust and inference boundary

Imported text is untrusted source content. It is rendered as text, not interpreted as HTML or executed. Import does not call Ollama/OpenRouter and does not infer approved requirements, decisions, assumptions, clarification answers, or references. Extracted sections remain ordinary editable draft material with agent export purpose `none`.


## Validation

Standard CI [run #49645215252](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49645215252) passed formatting, TypeScript typecheck, ESLint, 340 tests across 36 files, and production build. App integration tests verify that Markdown, MIME-typed Markdown, and plain-text previews remain unsaved until confirmation, and that cancellation writes no project or history record.
