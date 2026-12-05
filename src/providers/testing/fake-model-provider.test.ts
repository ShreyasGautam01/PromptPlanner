import { describe, expect, it } from 'vitest';
import {
  ModelProviderError,
  type ModelRequest,
} from '../../application/ports/model-provider';
import { FakeModelProvider } from './fake-model-provider';

function makeRequest(
  overrides: Partial<ModelRequest<{ topic: string }>> = {},
): ModelRequest<{ topic: string }> {
  return {
    operation: 'intent-analysis',
    operationVersion: 1,
    input: { topic: 'local-first notes app' },
    ...overrides,
  };
}

describe('FakeModelProvider', () => {
  it('returns deterministic typed output and reports provider capabilities', async () => {
    const provider = new FakeModelProvider({
      id: 'test-provider',
      model: 'test-model-v1',
      capabilities: { structuredOutput: true, streaming: false },
      respond: (request) => ({
        summary: `Analyzed: ${(request.input as { topic: string }).topic}`,
      }),
    });

    const result = await provider.generate<
      { topic: string },
      { summary: string }
    >(makeRequest());

    expect(result).toEqual({
      output: { summary: 'Analyzed: local-first notes app' },
      providerId: 'test-provider',
      model: 'test-model-v1',
      finishReason: 'stop',
    });
    expect(provider.capabilities).toEqual({
      structuredOutput: true,
      streaming: false,
    });
  });

  it('allows a request to override the configured model', async () => {
    const provider = new FakeModelProvider({ respond: () => ({ ok: true }) });

    const result = await provider.generate(makeRequest({ model: 'override-model' }));

    expect(result.model).toBe('override-model');
  });

  it('forwards caller cancellation and rejects with a normalized cancellation error', async () => {
    const controller = new AbortController();
    let markStarted!: () => void;
    let providerSignal: AbortSignal | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const provider = new FakeModelProvider({
      respond: (_request, signal) =>
        new Promise((resolve) => {
          providerSignal = signal;
          markStarted();
          signal.addEventListener('abort', () => resolve('late output'), { once: true });
        }),
    });

    const pending = provider.generate(makeRequest({ signal: controller.signal }));
    await started;
    controller.abort();

    await expect(pending).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'cancelled',
      providerId: 'fake',
      retryable: false,
    });
    expect(providerSignal?.aborted).toBe(true);
  });

  it('enforces request timeout and aborts the provider operation', async () => {
    let providerSignal: AbortSignal | undefined;
    const provider = new FakeModelProvider({
      respond: (_request, signal) =>
        new Promise((resolve) => {
          providerSignal = signal;
          signal.addEventListener('abort', () => resolve('late output'), { once: true });
        }),
    });

    await expect(provider.generate(makeRequest({ timeoutMs: 20 }))).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'timeout',
      providerId: 'fake',
      retryable: true,
    });
    expect(providerSignal?.aborted).toBe(true);
  });

  it('does not invoke the responder when the caller signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let invoked = false;
    const provider = new FakeModelProvider({
      respond: () => {
        invoked = true;
        return {};
      },
    });

    await expect(
      provider.generate(makeRequest({ signal: controller.signal })),
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(invoked).toBe(false);
  });

  it('rejects invalid timeout values before invoking the responder', async () => {
    let invoked = false;
    const provider = new FakeModelProvider({
      respond: () => {
        invoked = true;
        return {};
      },
    });

    await expect(provider.generate(makeRequest({ timeoutMs: 0 }))).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'invalid_request',
      providerId: 'fake',
    });
    expect(invoked).toBe(false);
  });

  it('normalizes unexpected provider exceptions without exposing their messages', async () => {
    const provider = new FakeModelProvider({
      respond: () => {
        throw new Error('raw provider details');
      },
    });

    await expect(provider.generate(makeRequest())).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'unknown',
      providerId: 'fake',
      message: 'The model provider request failed.',
    });
  });

  it('preserves an already normalized provider error', async () => {
    const provider = new FakeModelProvider({
      respond: () => {
        throw new ModelProviderError('unavailable', 'The local model is unavailable.', {
          providerId: 'fake',
          retryable: true,
        });
      },
    });

    await expect(provider.generate(makeRequest())).rejects.toMatchObject({
      code: 'unavailable',
      providerId: 'fake',
      retryable: true,
      message: 'The local model is unavailable.',
    });
  });
});
