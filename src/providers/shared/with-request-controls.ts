import {
  ModelProviderError,
  type ModelRequest,
} from '../../application/ports/model-provider';

export const MAX_MODEL_REQUEST_TIMEOUT_MS = 2_147_483_647;

type RequestControls = Pick<ModelRequest<unknown>, 'signal' | 'timeoutMs'>;

/**
 * Applies caller cancellation and a bounded timeout to a provider operation.
 * The provider receives a composed signal so it can stop underlying work.
 * The returned promise also settles on abort even when an adapter ignores it.
 */
export async function withRequestControls<T>(
  providerId: string,
  request: RequestControls,
  execute: (signal: AbortSignal) => Promise<T> | T,
): Promise<T> {
  const { signal: callerSignal, timeoutMs } = request;

  if (
    timeoutMs !== undefined &&
    (!Number.isSafeInteger(timeoutMs) ||
      timeoutMs <= 0 ||
      timeoutMs > MAX_MODEL_REQUEST_TIMEOUT_MS)
  ) {
    throw new ModelProviderError(
      'invalid_request',
      `timeoutMs must be a positive safe integer no greater than ${MAX_MODEL_REQUEST_TIMEOUT_MS}.`,
      { providerId },
    );
  }

  if (callerSignal?.aborted) {
    throw new ModelProviderError(
      'cancelled',
      'The model request was cancelled before it started.',
      { providerId },
    );
  }

  const controller = new AbortController();
  let rejectAbort!: (error: ModelProviderError) => void;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });

  const abortWithError = (error: ModelProviderError) => {
    if (controller.signal.aborted) {
      return;
    }

    controller.abort(error);
    rejectAbort(error);
  };

  const onCallerAbort = () => {
    abortWithError(
      new ModelProviderError('cancelled', 'The model request was cancelled.', {
        providerId,
      }),
    );
  };

  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  if (timeoutMs !== undefined) {
    timeoutId = setTimeout(() => {
      abortWithError(
        new ModelProviderError('timeout', 'The model request exceeded its time limit.', {
          providerId,
          retryable: true,
        }),
      );
    }, timeoutMs);
  }

  const operationPromise = Promise.resolve()
    .then(() => execute(controller.signal))
    .catch((error: unknown) => {
      if (error instanceof ModelProviderError) {
        throw error;
      }

      throw new ModelProviderError(
        'unknown',
        'The model provider request failed.',
        { providerId, cause: error },
      );
    });

  try {
    return await Promise.race([operationPromise, abortPromise]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }

    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}
