import { describe, expect, it, vi } from 'vitest';
import {
  isLoopbackOllamaEndpoint,
  MINIMUM_OLLAMA_STRUCTURED_OUTPUT_VERSION,
  normalizeOllamaEndpoint,
  OllamaModelProvider,
} from './ollama-provider';

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function withSupportedVersion(respond: (url: string, init?: RequestInit) => Promise<Response>) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url.endsWith('/api/version')) {
      return Promise.resolve(jsonResponse({ version: '0.5.1' }));
    }

    return respond(url, init);
  });
}

describe('OllamaModelProvider', () => {
  it('normalizes a root endpoint and rejects unsafe or malformed endpoint values', () => {
    expect(normalizeOllamaEndpoint(' http://127.0.0.1:11434/ ')).toBe('http://127.0.0.1:11434');
    expect(() => normalizeOllamaEndpoint('::::')).toThrow('Enter a valid Ollama endpoint');
    expect(() => normalizeOllamaEndpoint('file:///tmp/ollama')).toThrow(
      'must be an HTTP or HTTPS origin',
    );
    expect(() => normalizeOllamaEndpoint('http://user:password@localhost:11434')).toThrow(
      'without credentials',
    );
    expect(() => normalizeOllamaEndpoint('http://localhost:11434/api')).toThrow(
      'without credentials',
    );
    expect(isLoopbackOllamaEndpoint('http://localhost:11434')).toBe(true);
    expect(isLoopbackOllamaEndpoint('http://192.168.1.10:11434')).toBe(false);
  });

  it('rejects versions below Ollama 0.5.0 for JSON Schema structured output', async () => {
    const fetcher = vi.fn(async () => jsonResponse({ version: '0.4.16' }));
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });

    await expect(provider.listModels()).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'unsupported_capability',
      message: expect.stringContaining(MINIMUM_OLLAMA_STRUCTURED_OUTPUT_VERSION),
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('accepts later 0.x releases such as Ollama 0.40.16', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: vi.fn(async () => jsonResponse({ version: '0.40.16' })),
    });

    await expect(provider.getServerVersion()).resolves.toBe('0.40.16');
  });

  it('reports old servers that do not expose /api/version as unsupported', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: vi.fn(async () => jsonResponse({ error: 'not found' }, 404)),
    });

    await expect(provider.listModels()).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'unsupported_capability',
      message: expect.stringContaining('Upgrade Ollama'),
    });
  });

  it('checks the version and connection, then returns validated installed models', async () => {
    const fetcher = withSupportedVersion(async () =>
      jsonResponse({
        models: [
          {
            name: 'qwen2.5:3b',
            model: 'qwen2.5:3b',
            size: 2_000_000_000,
            modified_at: '2026-12-06T09:00:00Z',
            digest: 'abc',
          },
        ],
      }),
    );
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });

    await expect(provider.getServerVersion()).resolves.toBe('0.5.1');
    // Each independent operation verifies its own server capability.
    await expect(provider.listModels()).resolves.toEqual([
      {
        name: 'qwen2.5:3b',
        model: 'qwen2.5:3b',
        size: 2_000_000_000,
        modifiedAt: '2026-12-06T09:00:00Z',
      },
    ]);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe('http://127.0.0.1:11434/api/version');
    expect(String(fetcher.mock.calls[1]?.[0])).toBe('http://127.0.0.1:11434/api/version');
    expect(String(fetcher.mock.calls[2]?.[0])).toBe('http://127.0.0.1:11434/api/tags');
    expect(fetcher.mock.calls[2]?.[1]?.method).toBe('GET');
  });

  it('uses the browser global fetch with its global receiver by default', async () => {
    const browserFetch = vi.fn(function (
      this: unknown,
      input: RequestInfo | URL,
    ): Promise<Response> {
      expect(this).toBe(globalThis);

      const url = String(input);
      return Promise.resolve(
        url.endsWith('/api/version')
          ? jsonResponse({ version: '0.40.21' })
          : jsonResponse({ models: [{ name: 'qwen2.5-coder:1.5b' }] }),
      );
    });
    vi.stubGlobal('fetch', browserFetch);

    try {
      const provider = new OllamaModelProvider({
        baseUrl: 'http://127.0.0.1:11434',
      });

      await expect(provider.listModels()).resolves.toEqual([
        {
          name: 'qwen2.5-coder:1.5b',
          model: 'qwen2.5-coder:1.5b',
        },
      ]);
      expect(browserFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects a malformed model list instead of reporting a successful connection', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: withSupportedVersion(async () => jsonResponse({ models: [{ name: 42 }] })),
    });

    await expect(provider.listModels()).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
    });
  });

  it('maps HTTP rate limiting to a normalized retryable provider error', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: vi.fn(async () => jsonResponse({ error: 'busy' }, 429)),
    });

    await expect(provider.listModels()).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'rate_limited',
      providerId: 'ollama',
      retryable: true,
    });
  });

  it('sends a bounded non-streaming chat request with the JSON Schema and parses its output', async () => {
    const fetcher = withSupportedVersion(async () =>
      jsonResponse({
        model: 'qwen2.5:3b',
        message: {
          role: 'assistant',
          content: JSON.stringify({ summary: 'A local-first study planner.' }),
        },
        done: true,
        done_reason: 'stop',
        prompt_eval_count: 120,
        eval_count: 24,
      }),
    );
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });
    const schema = {
      type: 'object',
      properties: { summary: { type: 'string' } },
      required: ['summary'],
      additionalProperties: false,
    };

    const result = await provider.generate<{ originalRequest: string }, { summary: string }>({
      operation: 'intent-analysis',
      operationVersion: 1,
      model: 'qwen2.5:3b',
      systemPrompt: 'Return a structured interpretation.',
      outputSchema: schema,
      input: { originalRequest: 'Build a study planner.' },
      timeoutMs: 5_000,
    });

    expect(result).toEqual({
      output: { summary: 'A local-first study planner.' },
      providerId: 'ollama',
      model: 'qwen2.5:3b',
      finishReason: 'stop',
      usage: { inputTokens: 120, outputTokens: 24 },
    });
    const chatCall = fetcher.mock.calls[1];
    expect(String(chatCall?.[0])).toBe('http://127.0.0.1:11434/api/chat');
    expect(chatCall?.[1]?.method).toBe('POST');
    const body = JSON.parse(String(chatCall?.[1]?.body)) as {
      model: string;
      stream: boolean;
      format: Record<string, unknown>;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe('qwen2.5:3b');
    expect(body.stream).toBe(false);
    expect(body.format).toEqual(schema);
    expect(body.messages[0]).toEqual({
      role: 'system',
      content: 'Return a structured interpretation.',
    });
    expect(body.messages[1]).toEqual({
      role: 'user',
      content: JSON.stringify({ originalRequest: 'Build a study planner.' }, null, 2),
    });
  });

  it('applies one timeout across the version check and generation request', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      // Each individual request is shorter than the timeout, but the combined
      // operation is longer. A per-request timeout would incorrectly pass.
      await new Promise((resolve) => setTimeout(resolve, 15));

      if (String(input).endsWith('/api/version')) {
        return jsonResponse({ version: '0.5.1' });
      }

      return jsonResponse({
        model: 'qwen2.5:3b',
        message: { role: 'assistant', content: '{}' },
        done: true,
      });
    });
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: 'qwen2.5:3b',
        input: { originalRequest: 'Build a planner.' },
        timeoutMs: 20,
      }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'timeout',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects non-JSON model content as invalid_response', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: withSupportedVersion(async () =>
        jsonResponse({
          model: 'qwen2.5:3b',
          message: { role: 'assistant', content: 'Here is the analysis.' },
          done: true,
          done_reason: 'stop',
        }),
      ),
    });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: 'qwen2.5:3b',
        input: { originalRequest: 'Build a planner.' },
      }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_response',
      providerId: 'ollama',
    });
  });

  it('rejects an incomplete chat response rather than parsing it as complete output', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher: withSupportedVersion(async () =>
        jsonResponse({
          model: 'qwen2.5:3b',
          message: { role: 'assistant', content: '{}' },
          done: false,
        }),
      ),
    });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: 'qwen2.5:3b',
        input: { originalRequest: 'Build a planner.' },
      }),
    ).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it('rejects model selection that is blank before making a network request', async () => {
    const fetcher = vi.fn();
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });

    await expect(
      provider.generate({
        operation: 'intent-analysis',
        operationVersion: 1,
        model: '  ',
        input: { originalRequest: 'Build a planner.' },
      }),
    ).rejects.toMatchObject({ code: 'invalid_request' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('aborts the underlying fetch when the caller cancels a connection check', async () => {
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
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      fetcher,
    });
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
