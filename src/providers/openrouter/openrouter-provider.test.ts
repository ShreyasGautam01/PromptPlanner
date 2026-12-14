import { describe, expect, it, vi } from 'vitest';
import { OpenRouterModelProvider, toOpenRouterStrictJsonSchema } from './openrouter-provider';

const apiKey = 'sk-or-v1-' + 'a'.repeat(64);
const outputSchema = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    optionalNote: { type: 'string' },
  },
  required: ['answer'],
  additionalProperties: false,
};

function jsonResponse(value: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function modelCatalog() {
  return {
    data: [
      {
        id: 'provider/structured-model',
        name: 'Structured Model',
        context_length: 128000,
        supported_parameters: ['response_format', 'structured_outputs'],
        architecture: { output_modalities: ['text'] },
        pricing: { prompt: '0.000001', completion: '0.000002' },
      },
      {
        id: 'provider/plain-model',
        name: 'Plain JSON-only Model',
        supported_parameters: ['response_format'],
        architecture: { output_modalities: ['text'] },
      },
      {
        id: 'provider/image-model',
        name: 'Image Model',
        supported_parameters: ['structured_outputs'],
        architecture: { output_modalities: ['image'] },
      },
    ],
  };
}

describe('OpenRouterModelProvider', () => {
  it('rejects malformed API keys before making a request', () => {
    const fetcher = vi.fn();
    expect(() => new OpenRouterModelProvider({ apiKey: 'not-an-openrouter-key', fetcher })).toThrow(
      /valid OpenRouter API key/i,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('lists only user-accessible text models advertising structured outputs', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      expect(_input).toBeDefined();
      expect(_init).toBeDefined();
      return jsonResponse(modelCatalog());
    });
    const provider = new OpenRouterModelProvider({ apiKey, fetcher });

    await expect(provider.listModels()).resolves.toEqual([
      {
        id: 'provider/structured-model',
        name: 'Structured Model',
        contextLength: 128000,
        promptPrice: 0.000001,
        completionPrice: 0.000002,
      },
    ]);

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://openrouter.ai/api/v1/models/user');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer ' + apiKey);
    expect(init?.credentials).toBe('omit');
  });

  it('sends a strict JSON Schema chat completion and parses usage metadata', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      expect(_input).toBeDefined();
      expect(_init).toBeDefined();
      return jsonResponse({
        model: 'provider/structured-model:provider-x',
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: JSON.stringify({ answer: 'ready', optionalNote: null }),
            },
          },
        ],
        usage: { prompt_tokens: 42, completion_tokens: 9 },
      });
    });
    const provider = new OpenRouterModelProvider({ apiKey, fetcher });

    const result = await provider.generate<{ question: string }, { answer: string }>({
      operation: 'intent-analysis',
      operationVersion: 1,
      model: 'provider/structured-model',
      systemPrompt: 'Return structured content.',
      input: { question: 'Is the project ready?' },
      outputSchema,
    });

    expect(result).toEqual({
      output: { answer: 'ready' },
      providerId: 'openrouter',
      model: 'provider/structured-model:provider-x',
      finishReason: 'stop',
      usage: { inputTokens: 42, outputTokens: 9 },
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer ' + apiKey);

    const body = JSON.parse(String(init?.body)) as {
      model: string;
      stream: boolean;
      messages: Array<{ role: string; content: string }>;
      response_format: {
        type: string;
        json_schema: { name: string; strict: boolean; schema: typeof outputSchema };
      };
      provider: { require_parameters: boolean };
    };
    expect(body.model).toBe('provider/structured-model');
    expect(body.stream).toBe(false);
    expect(body.messages[0]?.role).toBe('system');
    expect(body.messages[0]?.content).toContain('Return structured content.');
    expect(body.messages[0]?.content).toContain(
      'Emit null for optional properties when no value is available.',
    );
    expect(body.messages[1]).toEqual({
      role: 'user',
      content: JSON.stringify({ question: 'Is the project ready?' }, null, 2),
    });
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'intent-analysis',
        strict: true,
        schema: {
          ...outputSchema,
          properties: {
            answer: { type: 'string' },
            optionalNote: { type: ['string', 'null'] },
          },
          required: ['answer', 'optionalNote'],
        },
      },
    });
    expect(body.provider).toEqual({ require_parameters: true });
  });

  it('normalizes nested optional properties for OpenRouter strict JSON Schema', () => {
    const schema = toOpenRouterStrictJsonSchema({
      type: 'object',
      properties: {
        name: { type: 'string' },
        details: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            note: { type: 'string' },
          },
          required: ['enabled'],
          additionalProperties: false,
        },
      },
      required: ['name'],
      additionalProperties: false,
    });

    expect(schema['required']).toEqual(['name', 'details']);
    expect((schema['properties'] as Record<string, unknown>)['details']).toEqual({
      type: ['object', 'null'],
      properties: {
        enabled: { type: 'boolean' },
        note: { type: ['string', 'null'] },
      },
      required: ['enabled', 'note'],
      additionalProperties: false,
    });
  });

  it('requires a model and JSON Schema before sending generation requests', async () => {
    const fetcher = vi.fn();
    const provider = new OpenRouterModelProvider({ apiKey, fetcher });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        input: { request: 'Plan a project.' },
        outputSchema,
      }),
    ).rejects.toMatchObject({ code: 'invalid_request' });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: 'provider/structured-model',
        input: { request: 'Plan a project.' },
      }),
    ).rejects.toMatchObject({ code: 'unsupported_capability' });

    expect(fetcher).not.toHaveBeenCalled();
  });

  it('maps authentication, permission, payment, rate-limit, and upstream failures', async () => {
    const cases = [
      [401, 'authentication', false],
      [403, 'permission_denied', false],
      [402, 'payment_required', false],
      [429, 'rate_limited', true],
      [503, 'unavailable', true],
    ] as const;

    for (const [status, code, retryable] of cases) {
      const provider = new OpenRouterModelProvider({
        apiKey,
        fetcher: async () =>
          jsonResponse({ error: { code: status, message: 'Sensitive provider detail' } }, status),
      });

      await expect(provider.listModels()).rejects.toMatchObject({
        code,
        retryable,
        providerId: 'openrouter',
      });
    }
  });

  it('surfaces Retry-After without automatically retrying a rate-limited request', async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ error: { code: 429, message: 'Rate limited' } }, 429, {
        'Retry-After': '12',
      }),
    );
    const provider = new OpenRouterModelProvider({ apiKey, fetcher });

    await expect(provider.listModels()).rejects.toMatchObject({
      code: 'rate_limited',
      retryable: true,
      message: expect.stringContaining('12 second(s)'),
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('accepts an HTTP-date Retry-After value', async () => {
    const retryAt = new Date(Date.now() + 30_000).toUTCString();
    const provider = new OpenRouterModelProvider({
      apiKey,
      fetcher: async () =>
        jsonResponse({ error: { code: 429, message: 'Rate limited' } }, 429, {
          'Retry-After': retryAt,
        }),
    });

    await expect(provider.listModels()).rejects.toMatchObject({
      code: 'rate_limited',
      retryable: true,
      message: expect.stringContaining('Wait until the provider'),
    });
  });

  it('does not expose raw provider error bodies in normalized messages', async () => {
    const provider = new OpenRouterModelProvider({
      apiKey,
      fetcher: async () =>
        jsonResponse(
          { error: { code: 400, message: 'Raw internal detail containing secrets' } },
          400,
        ),
    });

    const failure = await provider.listModels().catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'invalid_request' });
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toMatch(/Raw internal detail|secrets|sk-or-v1-/i);
  });

  it('rejects malformed JSON model output as an invalid response', async () => {
    const provider = new OpenRouterModelProvider({
      apiKey,
      fetcher: async () =>
        jsonResponse({
          choices: [{ message: { content: 'not-json' }, finish_reason: 'stop' }],
        }),
    });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: 'provider/structured-model',
        input: { request: 'Plan a project.' },
        outputSchema,
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('aborts the underlying fetch when the caller cancels model discovery', async () => {
    let started!: () => void;
    let receivedSignal: AbortSignal | undefined;
    const requestStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const fetcher = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          receivedSignal = init?.signal ?? undefined;
          started();
          receivedSignal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        }),
    );
    const provider = new OpenRouterModelProvider({ apiKey, fetcher });
    const controller = new AbortController();
    const pending = provider.listModels({ signal: controller.signal });
    await requestStarted;
    controller.abort();

    await expect(pending).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'cancelled',
    });
    expect(receivedSignal?.aborted).toBe(true);
  });
});
