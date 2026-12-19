# Ollama provider setup

- **Milestone:** PP-009
- **Provider:** Local Ollama HTTP API
- **Default endpoint:** `http://127.0.0.1:11434`

## What the integration does

The optional workspace panel can connect to Ollama, retrieve installed models, and run the versioned `intent-analysis` operation. Connection discovery uses `GET /api/tags`. Analysis uses `POST /api/chat` with a system instruction, the original request and workflow/category metadata, `stream: false`, and the operation's JSON Schema in the `format` field.

PromptPlanner validates both the Ollama HTTP response and the decoded intent-analysis object. A successful response is shown in a preview. It does not alter the project until the user chooses **Save proposals for review**. Saved requirements use `provenance: ai_proposed` and `status: proposed`; assumptions use `provenance: ai_proposed` and `status: unconfirmed`. Neither is accepted automatically.

## Version requirement

The integration requires **Ollama 0.5.0 or newer**, because the intent-analysis operation uses JSON Schema constrained output. The connection check calls `GET /api/version` and reports an unsupported-capability error before model discovery when the server is older or does not expose the version endpoint. To check your installed version locally, run `ollama --version` in a terminal.

## Local setup

1. Install or update Ollama to 0.5.0 or newer, then start it on the same machine as the browser.
2. Pull at least one model using the Ollama CLI, for example `ollama pull qwen2.5:3b`. The model name is only an example; choose a model compatible with your hardware and task.
3. Start PromptPlanner and open a project.
4. In **Analyze with Ollama**, keep the default endpoint or enter the endpoint you control.
5. Select **Check connection**, choose one of the discovered installed models, and run the analysis.

The endpoint and selected model may be remembered in browser localStorage as convenience preferences. They are not secrets. This integration does not store API keys or credentials.

## Browser origin / CORS

Ollama's HTTP server is separate from the web page. A browser request can fail even while Ollama works from the command line if the page origin is not allowed by Ollama's CORS configuration.

Ollama documents the `OLLAMA_ORIGINS` environment variable for additional browser origins. On Windows, set the variable in the user environment, quit Ollama from the system tray, and restart it so the application inherits the new value. Add only the exact PromptPlanner origin that you use, for example the local Vite origin `http://localhost:5173` or `http://127.0.0.1:5173`; the scheme, host, and port must match the browser address bar.

Example value (adjust to the exact origin):
```text
OLLAMA_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

For a deployed PromptPlanner page, the page's deployed origin must also be explicitly allowed by the Ollama server on the user's machine. The default endpoint still refers to the browser user's own computer. A hosted website does not make Ollama run on the hosting server.

## Privacy and network safety

- The user explicitly initiates the analysis; the panel sends only the original request and its workflow/category metadata.
- No prompt content is sent merely by opening a project or checking the local connection.
- Manual editing, project persistence, and Markdown export continue to work when Ollama is unavailable.
- The configured endpoint is the actual destination. A non-loopback address triggers a warning because the request leaves the local machine.
- The default local Ollama server does not provide authentication. Keep it bound to loopback and do not expose port 11434 publicly or through an unauthenticated tunnel.
- Model output is untrusted. Runtime schema validation happens before the preview; saving the preview creates unresolved proposals, not accepted facts.

## Troubleshooting

| Symptom | Check |
|---|---|
| Connection refused / unavailable | Confirm Ollama is running and the endpoint/port is correct |
| Connection check reports `Could not reach Ollama` even though direct browser requests work | Update PromptPlanner to the latest build. Older clients may call the browser's native `fetch` with the wrong receiver, producing an `Illegal invocation` error |
| Browser reports a CORS error | Add the exact page origin to `OLLAMA_ORIGINS`, restart Ollama, then reconnect |
| Connected but no models appear | Pull a model with the Ollama CLI, then check connection again |
| Selected model not found | Refresh the model list and select an installed model |
| Structured response validation fails | Retry with a model that follows JSON Schema reliably, or simplify the original request |
| Request times out | Try a smaller/faster model or a shorter source request; no project state is changed by a failed analysis |

## References

- [Ollama list models API](https://docs.ollama.com/api/tags)
- [Ollama chat API](https://docs.ollama.com/api/chat)
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- [Ollama local FAQ: environment variables and allowed origins](https://docs.ollama.com/faq)
