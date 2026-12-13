import * as z from 'zod';
import {
  ModelProviderError,
  type ModelProvider,
  type ModelProviderCapabilities,
  type ModelRequest,
  type ModelResult,
} from '../../application/ports/model-provider';
import { withRequestControls } from '../shared/with-request-controls';

const OPENROUTER_PROVIDER_ID = 'openrouter';
const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1/';
const OPENROUTER_KEY_PATTERN = /^sk-or-v1-[a-f0-9]{64}$/;

const PriceSchema = z.union([z.string(), z.number()]);

const OpenRouterModelsResponseSchema = z
  .object({
    data: z.array(
      z
        .object({
          id: z.string().min(1),
          name: z.string().min(1).optional(),
          context_length: z.number().int().positive().optional(),
          supported_parameters: z.array(z.string()).optional(),
          architecture: z
            .object({
              output_modalities: z.array(z.string()).optional(),
            })
            .passthrough()
            .optional(),
          pricing: z
            .object({
              prompt: PriceSchema.optional(),
              completion: PriceSchema.optional(),
            })
            .passthrough()
            .optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const ChatCompletionResponseSchema = z
  .object({
    model: z.string().min(1).optional(),
    choices: z
      .array(
        z
          .object({
            finish_reason: z.string().nullable().optional(),
            message: z
              .object({
                content: z.string().nullable().optional(),
              })
              .passthrough(),
          })
          .passthrough(),
      )
      .min(1),
    usage: z
      .object({
        prompt_tokens: z.number().int().nonnegative().optional(),
        completion_tokens: z.number().int().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export interface OpenRouterModelInfo {
  /** Stable model ID accepted by the chat-completions endpoint. */
  id: string;
  /** Human-readable model name when supplied by the catalog. */
  name: string;
  contextLength?: number;
  /** USD per input token, as published by the model catalog. */
  promptPrice?: number;
  /** USD per output token, as published by the model catalog. */
  completionPrice?: number;
}

export interface OpenRouterRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface OpenRouterModelProviderOptions {
  /** User-supplied OpenRouter key. It is held only by this in-memory adapter. */
  apiKey: string;
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

function parsePrice(value: string | number | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function normalizedRetryAfter(response: Response): string {
  const value = response.headers.get('Retry-After')?.trim();
  if (!value) return '';

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) {
    return ` Wait at least ${Math.ceil(seconds)} second(s) before retrying.`;
  }

  const retryAt = Date.parse(value);
  const secondsUntilRetry = Number.isFinite(retryAt)
    ? Math.ceil((retryAt - Date.now()) / 1_000)
    : 0;
  return secondsUntilRetry > 0
    ? ` Wait until the provider's retry time (at least ${secondsUntilRetry} second(s)).`
    : '';
}

function errorForHttpStatus(response: Response): ModelProviderError {
  const retryHint = normalizedRetryAfter(response);

  if (response.status === 401) {
    return new ModelProviderError(
      'authentication',
      'OpenRouter rejected the API key. Check that it is valid, active, and copied without extra characters.',
      { providerId: OPENROUTER_PROVIDER_ID },
    );
  }

  if (response.status === 403) {
    return new ModelProviderError(
      'permission_denied',
      'OpenRouter denied access. Check the API key permissions, workspace guardrails, and model privacy settings.',
      { providerId: OPENROUTER_PROVIDER_ID },
    );
  }

  if (response.status === 402) {
    const retryable = Boolean(retryHint);
    return new ModelProviderError(
      'payment_required',
      'OpenRouter could not authorize the request because of credits, a key spending limit, or an in-flight spending limit.' +
        retryHint +
        ' Check the account credits and API key limits before retrying.',
      { providerId: OPENROUTER_PROVIDER_ID, retryable },
    );
  }

  if (response.status === 429) {
    return new ModelProviderError(
      'rate_limited',
      'OpenRouter rate-limited this request.' +
        retryHint +
        (retryHint
          ? ''
          : ' Wait before retrying; repeated immediate requests may continue to fail.'),
      { providerId: OPENROUTER_PROVIDER_ID, retryable: true },
    );
  }

  if (response.status === 408 || response.status === 504) {
    return new ModelProviderError(
      'timeout',
      'OpenRouter did not complete the request before the time limit.',
      { providerId: OPENROUTER_PROVIDER_ID, retryable: true },
    );
  }

  if (response.status === 400) {
    return new ModelProviderError(
      'invalid_request',
      'OpenRouter rejected the request. The model may not support the requested structured-output schema.',
      { providerId: OPENROUTER_PROVIDER_ID },
    );
  }

  if (response.status === 404) {
    return new ModelProviderError(
      'unavailable',
      'The selected OpenRouter model or API endpoint was not found. Refresh the model list and select an available model.',
      { providerId: OPENROUTER_PROVIDER_ID },
    );
  }

  if (response.status === 502 || response.status === 503 || response.status >= 500) {
    return new ModelProviderError(
      'unavailable',
      'OpenRouter or the selected upstream model provider is temporarily unavailable.' + retryHint,
      { providerId: OPENROUTER_PROVIDER_ID, retryable: true },
    );
  }

  return new ModelProviderError(
    'unknown',
    `OpenRouter returned an unexpected HTTP status (${response.status}).`,
    { providerId: OPENROUTER_PROVIDER_ID },
  );
}

function toOperationSchemaName(operation: string): string {
  const normalized = operation.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return normalized || 'promptplanner_response';
}

type JsonSchema = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * OpenRouter strict JSON Schema requires every object property to appear in
 * "required". An originally optional property must therefore accept null.
 * The application-owned Zod schemas stay unchanged; nulls are removed from
 * object properties after parsing and before the use case validates output.
 */
export function toOpenRouterStrictJsonSchema(schema: JsonSchema): Record<string, unknown> {
  const result: Record<string, unknown> = { ...schema };
  const propertySchemas = schema['properties'];

  if (isRecord(propertySchemas)) {
    const requiredValue = schema['required'];
    const originalRequired = new Set(
      Array.isArray(requiredValue)
        ? requiredValue.filter((item): item is string => typeof item === 'string')
        : [],
    );
    const properties: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(propertySchemas)) {
      if (!isRecord(value)) {
        properties[key] = value;
        continue;
      }

      const nested = toOpenRouterStrictJsonSchema(value);
      properties[key] = originalRequired.has(key) ? nested : makeNullableSchema(nested);
    }

    result['properties'] = properties;
    result['required'] = Object.keys(properties);
    result['additionalProperties'] = false;
  }

  for (const keyword of ['items', 'contains', 'not', 'if', 'then', 'else'] as const) {
    const nested = schema[keyword];
    if (isRecord(nested)) result[keyword] = toOpenRouterStrictJsonSchema(nested);
  }

  for (const keyword of ['anyOf', 'oneOf', 'allOf', 'prefixItems'] as const) {
    const nested = schema[keyword];
    if (Array.isArray(nested)) {
      result[keyword] = nested.map((item) =>
        isRecord(item) ? toOpenRouterStrictJsonSchema(item) : item,
      );
    }
  }

  return result;
}

function makeNullableSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const schemaType = schema['type'];
  const schemaEnum = schema['enum'];

  if (Array.isArray(schemaType)) {
    return {
      ...schema,
      type: schemaType.includes('null') ? schemaType : [...schemaType, 'null'],
      ...(Array.isArray(schemaEnum) && !schemaEnum.includes(null)
        ? { enum: [...schemaEnum, null] }
        : {}),
    };
  }

  if (typeof schemaType === 'string') {
    return {
      ...schema,
      type: [schemaType, 'null'],
      ...(Array.isArray(schemaEnum) && !schemaEnum.includes(null)
        ? { enum: [...schemaEnum, null] }
        : {}),
    };
  }

  return { anyOf: [schema, { type: 'null' }] };
}

function omitOptionalNullProperties(value: unknown, schema: JsonSchema): unknown {
  const propertySchemas = schema['properties'];
  if (Array.isArray(value)) {
    const itemSchema = schema['items'];
    return value.map((item) =>
      isRecord(itemSchema) ? omitOptionalNullProperties(item, itemSchema) : item,
    );
  }

  if (!isRecord(value) || !isRecord(propertySchemas)) {
    return value;
  }

  const requiredValue = schema['required'];
  const required = new Set(
    Array.isArray(requiredValue)
      ? requiredValue.filter((item): item is string => typeof item === 'string')
      : [],
  );
  const output: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(value)) {
    const propertySchema = propertySchemas[key];
    if (item === null && isRecord(propertySchema) && !required.has(key)) {
      continue;
    }
    output[key] = isRecord(propertySchema)
      ? omitOptionalNullProperties(item, propertySchema)
      : item;
  }

  return output;
}

/**
 * Browser-fetch adapter for OpenRouter's OpenAI-compatible API.
 *
 * The API key is accepted by the constructor and retained only in this
 * instance. Callers must not persist it or include it in project data.
 */
export class OpenRouterModelProvider implements ModelProvider {
  readonly id = OPENROUTER_PROVIDER_ID;
  readonly capabilities: Readonly<ModelProviderCapabilities> = Object.freeze({
    structuredOutput: true,
    streaming: false,
  });

  private readonly apiKey: string;
  private readonly fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

  constructor(options: OpenRouterModelProviderOptions) {
    const apiKey = options.apiKey.trim();
    if (!OPENROUTER_KEY_PATTERN.test(apiKey)) {
      throw new ModelProviderError(
        'invalid_request',
        'Enter a valid OpenRouter API key in the format sk-or-v1- followed by 64 lowercase hexadecimal characters.',
        { providerId: OPENROUTER_PROVIDER_ID },
      );
    }

    this.apiKey = apiKey;
    this.fetcher = options.fetcher ?? fetch;
  }

  /**
   * Discover models available to this API key. The catalog is user-scoped
   * and only models advertising structured_outputs are returned because
   * PromptPlanner's operations require schema-constrained JSON.
   */
  listModels(options: OpenRouterRequestOptions = {}): Promise<OpenRouterModelInfo[]> {
    return withRequestControls(this.id, options, async (signal) => {
      const payload = await this.fetchJson('/models/user', { method: 'GET' }, signal);
      const parsed = OpenRouterModelsResponseSchema.safeParse(payload);

      if (!parsed.success) {
        throw new ModelProviderError(
          'invalid_response',
          'OpenRouter returned a model catalog in an unrecognized format.',
          { providerId: this.id, cause: parsed.error },
        );
      }

      return parsed.data.data
        .filter((model) => model.supported_parameters?.includes('structured_outputs'))
        .filter((model) => {
          const modalities = model.architecture?.output_modalities;
          return !modalities || modalities.includes('text');
        })
        .map((model) => ({
          id: model.id,
          name: model.name ?? model.id,
          ...(model.context_length !== undefined ? { contextLength: model.context_length } : {}),
          ...(parsePrice(model.pricing?.prompt) !== undefined
            ? { promptPrice: parsePrice(model.pricing?.prompt) }
            : {}),
          ...(parsePrice(model.pricing?.completion) !== undefined
            ? { completionPrice: parsePrice(model.pricing?.completion) }
            : {}),
        }));
    });
  }

  generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
    return withRequestControls(this.id, request, async (signal) => {
      const model = request.model?.trim();
      if (!model) {
        throw new ModelProviderError(
          'invalid_request',
          'Select an available OpenRouter model before running analysis.',
          { providerId: this.id },
        );
      }

      if (!request.outputSchema) {
        throw new ModelProviderError(
          'unsupported_capability',
          'PromptPlanner requires a JSON Schema for OpenRouter analysis requests.',
          { providerId: this.id },
        );
      }

      let inputContent: string | undefined;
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

      if (inputContent === undefined) {
        throw new ModelProviderError(
          'invalid_request',
          'The model request input must be JSON-serializable.',
          { providerId: this.id },
        );
      }

      const strictSchema = toOpenRouterStrictJsonSchema(request.outputSchema);
      const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
      if (request.systemPrompt) {
        messages.push({
          role: 'system',
          content:
            request.systemPrompt +
            '\\n\\nOpenRouter strict JSON Schema mode requires every property. Emit null for optional properties when no value is available.',
        });
      }
      messages.push({ role: 'user', content: inputContent });

      const payload = await this.fetchJson(
        '/chat/completions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages,
            stream: false,
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: toOperationSchemaName(request.operation),
                strict: true,
                schema: strictSchema,
              },
            },
            // Fail rather than silently route to an endpoint that ignores
            // structured-output parameters.
            provider: { require_parameters: true },
          }),
        },
        signal,
      );

      const parsed = ChatCompletionResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new ModelProviderError(
          'invalid_response',
          'OpenRouter returned a chat completion in an unrecognized format.',
          { providerId: this.id, cause: parsed.error },
        );
      }

      const choice = parsed.data.choices[0];
      const content = choice?.message.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        throw new ModelProviderError(
          'invalid_response',
          'OpenRouter did not return a structured text response. Your project has not been changed.',
          { providerId: this.id },
        );
      }

      let output: unknown;
      try {
        output = omitOptionalNullProperties(JSON.parse(content), request.outputSchema);
      } catch (error) {
        throw new ModelProviderError(
          'invalid_response',
          'OpenRouter did not return valid JSON. Your project has not been changed.',
          { providerId: this.id, cause: error },
        );
      }

      return {
        output: output as TOutput,
        providerId: this.id,
        model: parsed.data.model ?? model,
        finishReason:
          choice?.finish_reason === 'stop'
            ? 'stop'
            : choice?.finish_reason === 'length'
              ? 'length'
              : 'unknown',
        ...(parsed.data.usage
          ? {
              usage: {
                ...(parsed.data.usage.prompt_tokens !== undefined
                  ? { inputTokens: parsed.data.usage.prompt_tokens }
                  : {}),
                ...(parsed.data.usage.completion_tokens !== undefined
                  ? { outputTokens: parsed.data.usage.completion_tokens }
                  : {}),
              },
            }
          : {}),
      };
    });
  }

  private async fetchJson(path: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set('Authorization', 'Bearer ' + this.apiKey);
      response = await this.fetcher(
        new URL(path.startsWith('/') ? path.slice(1) : path, OPENROUTER_API_BASE),
        {
          ...init,
          signal,
          credentials: 'omit',
          headers,
        },
      );
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ModelProviderError(
        'unavailable',
        'Could not reach OpenRouter. Check the network connection and retry.',
        { providerId: this.id, retryable: true, cause: error },
      );
    }

    if (!response.ok) {
      throw errorForHttpStatus(response);
    }

    try {
      return await response.json();
    } catch (error) {
      throw new ModelProviderError(
        'invalid_response',
        'OpenRouter returned a response that was not valid JSON.',
        { providerId: this.id, cause: error },
      );
    }
  }
}
