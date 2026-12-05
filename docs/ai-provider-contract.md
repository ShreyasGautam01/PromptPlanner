# AI provider contract

- **Milestones:** PP-008 and PP-009
- **Status:** Provider-neutral contract with an Ollama HTTP adapter
- **Scope:** One complete, non-streaming model response and versioned intent analysis

## Boundary

Application use cases depend on ModelProvider from
src/application/ports/model-provider.ts. Provider adapters implement that
port; they own endpoint details, provider model identifiers, transport,
authentication, response parsing, and provider-specific error translation.

The domain and persisted ProjectBrief do not depend on provider types. A
provider request is an operation-scoped input, not a project mutation. The
application decides which minimum context to send and validates returned data
against the operation's runtime schema before it can become a proposal.

## Request and result

ModelRequest<TInput> carries:

- operation and operationVersion, identifying the versioned application
  operation;
- typed input, containing only the context required for that operation;
- optional model, allowing an explicit model override;
- optional systemPrompt and outputSchema, allowing an operation to provide provider-neutral instructions and a JSON Schema for structured output;
- optional signal and timeoutMs for cancellation and bounded execution.

ModelResult<TOutput> returns the output, stable provider ID, actual model
identifier, finish reason, and optional token usage. The generic output type
provides compile-time coordination between a use case and its adapter; it is
not runtime validation. Model output remains untrusted and must be parsed by
the operation's Zod schema before it can affect project state.

The port exposes generate for a complete response. It deliberately does not
prescribe prompts, chat-message formats, HTTP payloads, retries, or a universal
AI framework.

## Cancellation and timeout

- The caller may pass an AbortSignal. Cancellation rejects with
  ModelProviderError code cancelled.
- timeoutMs is a positive safe integer, capped at the maximum delay
  supported by the browser/Node timer API. The timeout starts when
  generate is called.
- Provider adapters use withRequestControls to combine caller cancellation
  with the timeout. The composed signal is passed to the underlying operation.
- The returned promise rejects on cancellation/timeout even when an adapter
  fails to stop its underlying work. Adapters should still honor the signal to
  avoid wasting resources.
- Invalid timeout values fail as invalid_request before provider work starts.

## Errors

All expected provider failures use ModelProviderError with a provider-neutral
code:

| Code | Meaning |
|---|---|
| cancelled | Caller cancelled the request |
| timeout | Request exceeded its time limit |
| unavailable | Provider or model could not be reached |
| authentication | Provider rejected authentication |
| rate_limited | Provider imposed a request limit |
| invalid_request | Request or local configuration is invalid |
| invalid_response | Response could not be parsed or interpreted |
| unsupported_capability | Requested behavior is not supported |
| unknown | Failure has no more specific normalized category |

The error also includes providerId and a retryable hint. Retryability is
explicit rather than inferred by UI code from message text. User-facing
messages and logs must not contain credentials, full prompts, or complete
model responses.

## Capabilities

Each provider reports:

- structuredOutput: whether it can request constrained/structured output
  from the model API. This does not remove the application's obligation to
  validate the result.
- streaming: whether incremental delivery is available from that provider.

PP-008 only defines complete-response generate; it does not add a streaming
method or event protocol. Implementations must report streaming: false
until a streaming contract is added. Consumers must not infer that a stream
method exists from the flag alone.

## Fake provider

FakeModelProvider accepts a deterministic responder supplied by a test.
It performs no network or browser I/O, supports configurable capability flags,
honors the shared cancellation/timeout behavior, and does not retain request
inputs. Tests can therefore exercise application/provider boundaries without
a live model or provider endpoint.

## Ollama adapter (PP-009)

The adapter lives in `src/providers/ollama/ollama-provider.ts` and uses
browser `fetch`, not the Ollama SDK. It validates a root HTTP(S) endpoint,
checks `GET /api/version`, requires Ollama 0.5.0 or newer for JSON Schema
structured output, lists installed models through `GET /api/tags`, and
generates a complete response through `POST /api/chat` with `stream: false`
and the operation JSON Schema in `format`. Request cancellation and timeout
are applied to both version/model discovery and generation.

The browser sends content directly to the configured endpoint. The default
is loopback, but a user can configure a remote endpoint; the workspace warns
that analysis content then leaves the local machine. The application sends
only the context explicitly selected by its use case, never the full
ProjectBrief automatically. Browser origin permissions may need to be added
to Ollama's `OLLAMA_ORIGINS`; see [Ollama setup](ollama-provider.md).

## Intent analysis (PP-009)

`analyzeIntent` is operation `intent-analysis`, version `1`. Its Zod schema
validates the output at runtime. A separate explicit JSON Schema is sent to
Ollama for constrained generation; JSON Schema does not replace runtime
validation. The use case receives only the original request, workflow mode,
and task category.

The result is displayed as a preview. Saving is a separate user action that
uses the AI-only domain batch command to add requirements with
`provenance: ai_proposed`, `status: proposed`, and assumptions with
`provenance: ai_proposed`, `status: unconfirmed`. One batch creates one
project revision. No AI item is implicitly accepted. A provider, timeout,
cancellation, or output-validation failure leaves canonical project data
unchanged.

## Intentionally deferred

PP-009 does not implement OpenRouter, gap analysis, clarification generation,
retry orchestration, provider credential storage, or streaming. Manual
project editing, local persistence, and deterministic export remain
independent of provider availability.
