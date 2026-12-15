# Markdown prompt and specification import

PP-020 allows an existing Markdown prompt or specification to become a new PromptPlanner project without an AI call.

## Input boundary

The browser accepts `.md` and `.markdown` files up to 1 MiB. The decoded text must fit the `ProjectBrief.originalRequest` limit of 100,000 JavaScript characters. Empty input, an oversized file, and unsupported file extensions are rejected before a project is saved.

Import is local to the browser. It uses the FileReader API and does not upload the file, call Ollama/OpenRouter, interpret embedded HTML, or execute content.

## What becomes project data

The complete decoded document is retained in `originalRequest`. This is the immutable source record and preserves the Markdown syntax and original line endings.

The project title is taken from the first level-one ATX heading (`# Heading`) outside a fenced code block. If there is no such heading, the file name without its `.md` or `.markdown` extension is used.

ATX headings (`#` through `######`) are used to build editable brief sections. Nested headings are displayed with their parent path, such as `Product / Constraints / Offline mode`. Text before the first heading becomes an `Imported content` section when it is non-empty. Fenced code blocks using backticks or tildes are kept as content; heading-looking lines inside them do not create sections. Very long section content is divided into continuation sections to respect the schema's 50,000-character section limit.

The derived section list is capped at 100 sections. The original Markdown remains complete in `originalRequest` even if more headings or content cannot be shown as separate sections.

## What import deliberately does not infer

Markdown prose is not automatically converted into accepted requirements, decisions, assumptions, clarification answers, or references. Those structures remain empty after import. Derived sections start as `in_progress` and have agent export purpose `none`; they are ordinary editable project material, not approved repository instructions or skills.

This boundary matters because a Markdown file may contain examples, proposals, quoted requirements, alternatives, or obsolete notes. Syntax alone cannot establish which statements are binding decisions. The user can review and structure the material manually, then run an AI analysis separately.

## Project lifecycle

Import creates a new project ID, revision 1, and fresh creation/update timestamps. It does not overwrite an existing project. After parsing, the project home presents a preview of the proposed title, extracted section headings, section excerpts, and a bounded preview of the original source. The preview is not persisted. Persistence occurs only after the user explicitly selects **Create draft project** and the imported project passes the current strict `ProjectBrief` schema. Canceling the preview leaves the project repository unchanged.

## Validation

The parser and UI flow are covered by automated tests for source preservation, heading hierarchy, fenced code blocks, blank/repeated headings, content limits, section limits, and application import behavior. The final standard CI [run #49542343739](https://github.com/ShreyasGautam01/PromptPlanner/actions/runs/49542343739) passed formatting, TypeScript typecheck, ESLint, 259 tests across 27 files, and production build.


## Preview before creation (PP-033)

Selecting a Markdown file parses it locally and opens a review step. The preview shows the proposed project title, the number and names of extracted sections, short section excerpts, and up to 1,200 characters of the original Markdown. The user can choose another file, create the draft, or cancel. The preview does not write to IndexedDB or increment any project revision. Only the explicit create action saves a new project and its first history snapshot.
