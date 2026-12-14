import type { ModelProvider } from '../application/ports/model-provider';

export type EvaluationProviderKind = 'ollama' | 'openrouter';

/**
 * An ephemeral handle to the provider already configured in the workspace.
 * This object may hold a credential-bearing adapter; never persist or serialize it.
 */
export interface EvaluationProviderSession {
  provider: ModelProvider;
  providerKind: EvaluationProviderKind;
  model: string;
}
