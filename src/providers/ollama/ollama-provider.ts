import * as z from 'zod';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelProviderCapabilities,
  type ModelRequest,
  type ModelResult,
} from '../../application/ports/model-provider';
import { withRequestControls } from '../shared/with-request-controls';

const OllamaModelsResponseSchema = z
  .object({
    models: z.array(
      z
        .object({
          name: z.string().min(1),
          model: z.string().min(1).optional(),
          size: z.number().int().nonnegative().optional(),
          modified_at: z.string().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const OllamaVersionResponseSchema = z
  .object({
    version: z.string().min(1),
  })
  .passthrough();

const OllamaChatResponseSchema = z
  .object({
    model: z.string().min(1),
    message: z
      .object({
        role: z.string(),
        content: z.string(),
      })
      .passthrough(),
    done: z.boolean(),
    done_reason: z.string().optional(),
    prompt_eval_count: z.number().int().nonnegative().optional(),
    eval_count: z.number().int().nonnegative().optional(),
  })
  .passthrough();

export interface OllamaModelInfo {
  /** Name accepted by Ollama's model parameter. */
  name: string;
  /** API's canonical model identifier when supplied. */
  model: string;
  size?: number;
  modifiedAt?: string;
}

export interface OllamaRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface OllamaModelProviderOptions {
  baseUrl: string;
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

type RequestControls = Pick<ModelRequest<unknown>, 'timeoutMs' | 'signal'>;

const OLLAMA_PROVIDER_ID = 'ollama';

/** JSON Schema constrained output was introduced in Ollama 0.5.0. */
export const MINIMUM_OLLAMA_STRUCTURED_OUTPUT_VERSION = '0.5.0';

function parseOllamaVersion(value: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(value.trim());

  if (!match) {
    return null;
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function supportsStructuredOutputs(version: string): boolean {
  const parsed = parseOllamaVersion(version);
  const minimum = parseOllamaVersion(MINIMUM_OLLAMA_STRUCTURED_OUTPUT_VERSION);

  if (!parsed || !minimum) {
    return false;
  }

  for (let index = 0; index < parsed.length; index += 1) {
    if (parsed[index] !== minimum[index]) {
      return parsed[index]! > minimum[index]!;
    }
  }

  return true;
}

export function normalizeOllamaEndpoint(value: string): string {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch (error) {
    throw new ModelProviderError(
      'invalid_request',
      'Enter a valid Ollama endpoint, such as http://127.0.0.1:11434.',
      { providerId: OLLAMA_PROVIDER_ID, cause: error },
    );
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new ModelProviderError(
      'invalid_request',
      'The Ollama endpoint must be an HTTP or HTTPS origin without credentials, a path, query, or fragment.',
      { providerId: OLLAMA_PROVIDER_ID },
    );
  }

  return url.origin;
}

export function isLoopbackOllamaEndpoint(value: string): boolean {
  try {
    const hostname = new URL(normalizeOllamaEndpoint(value)).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

function errorForHttpStatus(status: number): ModelProviderError {
  if (status === 401 || status === 403) {
    return new ModelProviderError(
      'authentication',
      'Ollama rejected the request. Check the endpoint or any proxy authentication settings.',
      { providerId: OLLAMA_PROVIDER_ID },
    );
  }

  if (status === 404) {
    return new ModelProviderError(
      'unavailable',
      'The Ollama endpoint or selected model was not found. Check the endpoint and installed model.',
      { providerId: OLLAMA_PROVIDER_ID },
    );
  }

  if (status === 408 || status === 504) {
    return new ModelProviderError(
      'timeout',
      'Ollama did not respond before the request timed out.',
      { providerId: OLLAMA_PROVIDER_ID, retryable: true },
    );
  }

  if (status === 429) {
    return new ModelProviderError(
      'rate_limited',
      'Ollama is busy or has too many queued requests. Retry when it is available.',
      { providerId: OLLAMA_PROVIDER_ID, retryable: true },
    );
  }

  if (status === 400) {
    return new ModelProviderError(
      'invalid_request',
      'Ollama rejected the request. Check the model and structured-output support.',
      { providerId: OLLAMA_PROVIDER_ID },
    );
  }

  if (status >= 500) {
    return new ModelProviderError(
      'unavailable',
      'The Ollama server encountered an error. Check that it is running and retry.',
      { providerId: OLLAMA_PROVIDER_ID, retryable: true },
    );
  }

  return new ModelProviderError(
    'unknown',
    `Ollama returned an unexpected HTTP status (${status}).`,
    { providerId: OLLAMA_PROVIDER_ID },
  );
}

/**
 * Browser fetch adapter for Ollama's local HTTP API. It intentionally uses
 * the stable REST endpoints rather than importing the Ollama SDK.
 */
export class OllamaModelProvider implements ModelProvider {
  readonly id = OLLAMA_PROVIDER_ID;
  readonly capabilities: Readonly<ModelProviderCapabilities> = Object.freeze({
    structuredOutput: true,
    streaming: false,
  });

  readonly baseUrl: string;
  private readonly fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

  constructor(options: OllamaModelProviderOptions) {
    this.baseUrl = normalizeOllamaEndpoint(options.baseUrl);
    // Browser fetch is receiver-sensitive; retain the global receiver when storing it.
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  }

  async getServerVersion(options: OllamaRequestOptions = {}): Promise<string> {
    const versionNotFoundMessage =
      'This Ollama server does not expose /api/version. Upgrade Ollama to version 0.5.0 or newer to use JSON Schema structured output.';
    const payload = await this.fetchJson(
      '/api/version',
      { method: 'GET' },
      options,
      versionNotFoundMessage,
    );
    const parsed = OllamaVersionResponseSchema.safeParse(payload);

    if (!parsed.success) {
      throw new ModelProviderError(
        'invalid_response',
        'Ollama returned an unrecognized server-version response.',
        { providerId: this.id, cause: parsed.error },
      );
    }

    if (!supportsStructuredOutputs(parsed.data.version)) {
      throw new ModelProviderError(
        'unsupported_capability',
        `Ollama ${parsed.data.version} is too old for JSON Schema structured output. Upgrade to ${MINIMUM_OLLAMA_STRUCTURED_OUTPUT_VERSION} or newer.`,
        { providerId: this.id },
      );
    }

    return parsed.data.version;
  }

  async listModels(options: OllamaRequestOptions = {}): Promise<OllamaModelInfo[]> {
    return withRequestControls(this.id, options, async (signal) => {
      await this.getServerVersion({ signal });
      const payload = await this.fetchJson('/api/tags', { method: 'GET' }, { signal });
      const parsed = OllamaModelsResponseSchema.safeParse(payload);

      if (!parsed.success) {
        throw new ModelProviderError(
          'invalid_response',
          'Ollama returned a model list in an unrecognized format.',
          { providerId: this.id, cause: parsed.error },
        );
      }

      return parsed.data.models.map((item) => ({
        name: item.model ?? item.name,
        model: item.model ?? item.name,
        ...(item.size !== undefined ? { size: item.size } : {}),
        ...(item.modified_at ? { modifiedAt: item.modified_at } : {}),
      }));
    });
  }

  generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
    return withRequestControls(this.id, request, async (signal) => {
      const model = request.model?.trim();

      if (!model) {
        throw new ModelProviderError(
          'invalid_request',
          'Select an installed Ollama model before running analysis.',
          { providerId: this.id },
        );
      }

      await this.getServerVersion({ signal });

      if (request.outputSchema && !this.capabilities.structuredOutput) {
        throw new ModelProviderError(
          'unsupported_capability',
          'The selected provider cannot request structured output.',
          { providerId: this.id },
        );
      }

      let inputContent: string;

      try {
        inputContent =
          typeof request.input === 'string'
            ? request.input
            : JSON.stringify(request.input, null, 2);
      } catch (error) {
        throw new ModelProviderError(
          'invalid_request',
          'The model request input must be JSON-serializable.',
          { providerId: this.id, cause: error },
        );
      }

      const messages: Array<{ role: 'system' | 'user'; content: string }> = [];

      if (request.systemPrompt) {
        messages.push({ role: 'system', content: request.systemPrompt });
      }

      messages.push({ role: 'user', content: inputContent });

      const payload = await this.fetchJson(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages,
            stream: false,
            format: request.outputSchema ?? 'json',
          }),
        },
        { signal },
      );

      const parsed = OllamaChatResponseSchema.safeParse(payload);

      if (!parsed.success) {
        throw new ModelProviderError(
          'invalid_response',
          'Ollama returned a chat response in an unrecognized format.',
          { providerId: this.id, cause: parsed.error },
        );
      }

      if (parsed.data.done === false) {
        throw new ModelProviderError(
          'invalid_response',
          'Ollama returned an incomplete response.',
          { providerId: this.id },
        );
      }

      let output: unknown;

      try {
        output = JSON.parse(parsed.data.message.content);
      } catch (error) {
        throw new ModelProviderError(
          'invalid_response',
          'Ollama did not return valid JSON. Your project has not been changed.',
          { providerId: this.id, cause: error },
        );
      }

      const finishReason =
        parsed.data.done_reason === 'length'
          ? 'length'
          : parsed.data.done_reason === 'stop'
            ? 'stop'
            : 'unknown';

      return {
        output: output as TOutput,
        providerId: this.id,
        model: parsed.data.model,
        finishReason,
        ...(parsed.data.prompt_eval_count !== undefined || parsed.data.eval_count !== undefined
          ? {
              usage: {
                ...(parsed.data.prompt_eval_count !== undefined
                  ? { inputTokens: parsed.data.prompt_eval_count }
                  : {}),
                ...(parsed.data.eval_count !== undefined
                  ? { outputTokens: parsed.data.eval_count }
                  : {}),
              },
            }
          : {}),
      };
    });
  }

  private async fetchJson(
    path: string,
    init: RequestInit,
    controls: RequestControls,
    notFoundMessage?: string,
  ): Promise<unknown> {
    return withRequestControls(this.id, controls, async (signal) => {
      let response: Response;

      try {
        response = await this.fetcher(new URL(path, `${this.baseUrl}/`), {
          ...init,
          signal,
        });
      } catch (error) {
        throw new ModelProviderError(
          'unavailable',
          'Could not reach Ollama. Check that the local server is running and the browser origin is allowed.',
          { providerId: this.id, retryable: true, cause: error },
        );
      }

      if (!response.ok) {
        if (response.status === 404 && notFoundMessage) {
          throw new ModelProviderError('unsupported_capability', notFoundMessage, {
            providerId: this.id,
          });
        }

        throw errorForHttpStatus(response.status);
      }

      try {
        return await response.json();
      } catch (error) {
        throw new ModelProviderError(
          'invalid_response',
          'Ollama returned invalid JSON from its API.',
          { providerId: this.id, cause: error },
        );
      }
    });
  }
}
