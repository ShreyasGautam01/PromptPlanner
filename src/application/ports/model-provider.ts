/**
 * Provider-neutral contract for one model operation.
 *
 * Operation-specific input and output schemas belong to application use cases,
 * not to provider adapters. The application must validate untrusted output.
 */
export interface ModelRequest<TInput = unknown> {
  /** Stable operation name, such as "intent-analysis". */
  operation: string;
  /** Version of the operation's input/output contract. */
  operationVersion: number;
  input: TInput;
  /** Optional provider model override; omit to use the provider's configured default. */
  model?: string;
  /** Optional system instruction, translated by each adapter to its native API format. */
  systemPrompt?: string;
  /** Optional JSON Schema used when the provider supports structured output. */
  outputSchema?: Readonly<Record<string, unknown>>;
  /** Maximum request duration, measured from the call to generate(). */
  timeoutMs?: number;
  /** Caller-owned cancellation signal. */
  signal?: AbortSignal;
}

export type ModelFinishReason = 'stop' | 'length' | 'unknown';

export interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ModelResult<TOutput = unknown> {
  output: TOutput;
  /** Stable provider identifier, not a display name. */
  providerId: string;
  /** Actual model identifier reported/used by the provider. */
  model: string;
  finishReason: ModelFinishReason;
  usage?: ModelUsage;
}

export interface ModelProviderCapabilities {
  /** The provider can request constrained/structured output from its model API. */
  readonly structuredOutput: boolean;
  /** The provider can deliver incremental output through a supported streaming API. */
  readonly streaming: boolean;
}

export interface ModelProvider {
  readonly id: string;
  readonly capabilities: Readonly<ModelProviderCapabilities>;

  generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>>;
}

export type ModelProviderErrorCode =
  | 'cancelled'
  | 'timeout'
  | 'unavailable'
  | 'authentication'
  | 'permission_denied'
  | 'payment_required'
  | 'rate_limited'
  | 'invalid_request'
  | 'invalid_response'
  | 'unsupported_capability'
  | 'unknown';

export interface ModelProviderErrorOptions {
  providerId: string;
  retryable?: boolean;
  cause?: unknown;
}

/**
 * Normalized, provider-independent failure. Messages should be safe to show
 * to users and must not contain prompts, credentials, or complete responses.
 */
export class ModelProviderError extends Error {
  readonly code: ModelProviderErrorCode;
  readonly providerId: string;
  readonly retryable: boolean;

  constructor(code: ModelProviderErrorCode, message: string, options: ModelProviderErrorOptions) {
    super(message, { cause: options.cause });
    this.name = 'ModelProviderError';
    this.code = code;
    this.providerId = options.providerId;
    this.retryable = options.retryable ?? false;
  }
}
