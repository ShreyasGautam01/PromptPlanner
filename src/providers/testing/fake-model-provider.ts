import type {
  ModelProvider,
  ModelProviderCapabilities,
  ModelRequest,
  ModelResult,
} from '../../application/ports/model-provider';
import { withRequestControls } from '../shared/with-request-controls';

export type FakeModelResponder = (
  request: ModelRequest<unknown>,
  signal: AbortSignal,
) => unknown | Promise<unknown>;

export interface FakeModelProviderOptions {
  id?: string;
  model?: string;
  capabilities?: Partial<ModelProviderCapabilities>;
  respond: FakeModelResponder;
}

/**
 * Deterministic test double. It performs no network or browser I/O and does
 * not retain request inputs. Tests supply the output through the responder.
 */
export class FakeModelProvider implements ModelProvider {
  readonly id: string;
  readonly capabilities: Readonly<ModelProviderCapabilities>;

  private readonly defaultModel: string;
  private readonly respond: FakeModelResponder;

  constructor(options: FakeModelProviderOptions) {
    this.id = options.id?.trim() || 'fake';
    this.defaultModel = options.model?.trim() || 'fake-model';
    this.capabilities = Object.freeze({
      structuredOutput: options.capabilities?.structuredOutput ?? true,
      streaming: options.capabilities?.streaming ?? false,
    });
    this.respond = options.respond;
  }

  async generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
    const model = request.model?.trim() || this.defaultModel;
    const output = await withRequestControls(
      this.id,
      request,
      (signal) => this.respond(request, signal),
    );

    return {
      output: output as TOutput,
      providerId: this.id,
      model,
      finishReason: 'stop',
    };
  }
}
