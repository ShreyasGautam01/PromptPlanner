# OpenRouter provider setup

- **Milestone:** PP-015
- **Provider:** OpenRouter hosted inference
- **API base:** `https://openrouter.ai/api/v1`

## What the integration does

OpenRouter is an optional hosted alternative to the local Ollama adapter. It reuses the existing provider-neutral `ModelProvider` contract and the same validated application operations:

- `intent-analysis` sends the immutable original request, workflow mode, and task category.
- `gap-analysis` sends scoped brief context required to identify missing information.
- `consistency-check` sends scoped project context required to compare accepted requirements and decided decisions.

The application still validates every response using its operation-specific Zod schema. Hosted model output is untrusted and never becomes accepted project state automatically. Intent proposals, clarification candidates, and consistency findings remain previews until the user explicitly saves them.

## API key and browser security

1. Create an OpenRouter API key in the [OpenRouter key settings](https://openrouter.ai/settings/keys).
2. Configure a spending limit on the key before using it. A leaked or misused key can spend account credits.
3. In PromptPlanner, select **OpenRouter · hosted**, paste the key, and choose **Check connection**.
4. Choose one of the structured-output models returned for that key.
5. Read and acknowledge the hosted-data disclosure before running an analysis operation.

PromptPlanner validates the documented `sk-or-v1-` key format and sends the value as an HTTP Bearer credential. It is held in React component memory only. It is not written to localStorage, sessionStorage, IndexedDB, project records, Markdown exports, logs, or source files. Clearing the key or unmounting the workspace removes the application reference to it.

**A browser-side key is not equivalent to a server-side secret.** The key is present in the browser process while connected and can be exposed by compromised page scripts, browser extensions, developer tools, or a compromised deployment. Use a separate key with a conservative spending limit. Do not use a personal unrestricted key in a deployment you do not control. PromptPlanner does not provide a backend proxy or key vault.

The model-discovery request sends the API key to OpenRouter but does not send project prompt content. Project content is sent only when the user explicitly starts an analysis after acknowledging the disclosure. The acknowledgement resets when the provider, API key, or selected model changes.

## Model discovery and selection

PromptPlanner calls the authenticated `GET /api/v1/models/user` endpoint. This catalog is scoped to models accessible through the supplied key and its workspace guardrails, provider preferences, and privacy settings.

The adapter only offers text models whose catalog metadata includes the `structured_outputs` capability. The selected model is used through `POST /api/v1/chat/completions` with:

- `stream: false`;
- the operation's JSON Schema in `response_format` using `type: json_schema` and `strict: true`;
- `provider.require_parameters: true`, so routing fails rather than silently choosing an endpoint that ignores the structured-output requirement.

The three PromptPlanner operation schemas contain optional properties. For strict mode, the adapter adds those properties to the JSON Schema `required` array and allows `null` for the fields that were optional. It removes those optional `null` values from parsed object properties before returning the response to the application. The operation-specific Zod schema remains unchanged and is still the final validator. This isolates OpenRouter's strict-mode representation from the application's domain and operation contracts.

Catalog pricing is displayed as USD per million input/output tokens when provided by OpenRouter. Pricing and provider availability can change. Check the current model page and provider policy before using a model; PromptPlanner does not promise that a model is free.

## Hosted-data disclosure

OpenRouter proxies requests to upstream model providers. Model providers can have different prompt-retention, logging, and training practices. OpenRouter's own privacy policy explains that inputs are transmitted to the selected or automatically routed model provider; users should review the policies for the model/provider they select.

The UI discloses the context sent by each operation:

| Operation | Content sent |
|---|---|
| Intent analysis | Original request, workflow mode, and task category |
| Gap analysis | Original request and scoped brief context such as relevant sections, requirement text/status, decisions, assumptions, and existing question summaries |
| Consistency check | Scoped project context needed to compare accepted requirements and decided decisions |

Project IDs, revision/export metadata, browser persistence records, and unrelated references are not included by these operations. The user is responsible for deciding whether the selected hosted provider is appropriate for the content.

## Errors, limits, retries, and cancellation

The adapter maps common provider outcomes to normalized errors:

| HTTP status | PromptPlanner handling |
|---|---|
| 400 | Invalid request or unsupported structured-output parameters |
| 401 | Invalid, expired, or revoked API key |
| 402 | Credits, key spending limit, or in-flight spending budget exhausted |
| 403 | Permission, workspace guardrail, or privacy restriction |
| 408 / 504 | Timeout |
| 429 | Rate limited |
| 502 / 503 / 5xx | Upstream provider or service unavailable |

When OpenRouter provides a `Retry-After` header in seconds or HTTP-date form, PromptPlanner includes the wait guidance in the normalized error. It does not automatically retry billable generations. Retry manually after addressing the cause; some 402 spending-limit errors will not recover by waiting.

Requests are non-streaming because the existing provider contract returns complete validated objects. The cancel action aborts the browser fetch and stops PromptPlanner from waiting for a result. OpenRouter notes that cancellation of a non-streaming request may not stop upstream generation or prevent charges; do not treat cancellation as a billing guarantee.

## Local/manual fallback

- No API key is needed to create, edit, save, resume, or export projects.
- A missing/invalid key, empty compatible-model catalog, unavailable upstream provider, rate limit, timeout, or malformed response does not change the canonical project.
- The Ollama provider remains available as a local alternative.
- Markdown and software-package exports do not call OpenRouter.

## References

- [OpenRouter API authentication](https://openrouter.ai/docs/api_reference/authentication)
- [OpenRouter Models API](https://openrouter.ai/docs/api_reference/models)
- [OpenRouter chat completions API](https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion)
- [OpenRouter structured-output guidance](https://openrouter.ai/blog/tutorials/structured-output-llm/)
- [OpenRouter errors and debugging](https://openrouter.ai/docs/api_reference/errors-and-debugging)
- [OpenRouter rate limits](https://openrouter.ai/docs/api_reference/limits)
- [OpenRouter privacy policy](https://openrouter.ai/privacy)
