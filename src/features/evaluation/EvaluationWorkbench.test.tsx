import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  ModelProvider,
  ModelRequest,
  ModelResult,
} from '../../application/ports/model-provider';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import { EvaluationWorkbench } from './EvaluationWorkbench';

const OUTPUTS: Record<string, unknown> = {
  'intent-analysis': {
    summary: 'A concise synthetic intent summary.',
    objective: 'Preserve the synthetic request faithfully.',
    targetUsers: [],
    desiredOutcomes: [],
    requirements: [],
    assumptions: [],
  },
  'gap-analysis': { questions: [] },
  'consistency-check': { findings: [] },
};

function createProvider(): ModelProvider {
  return {
    id: 'evaluation-test-provider',
    capabilities: { structuredOutput: true, streaming: false },
    async generate<TInput, TOutput>(
      request: ModelRequest<TInput>,
    ): Promise<ModelResult<TOutput>> {
      return {
        output: OUTPUTS[request.operation] as TOutput,
        providerId: 'evaluation-test-provider',
        model: 'synthetic-test-model',
        finishReason: 'stop',
        usage: { inputTokens: 12, outputTokens: 8 },
      };
    },
  };
}

function createSession(
  providerKind: EvaluationProviderSession['providerKind'] = 'ollama',
): EvaluationProviderSession {
  return {
    provider: createProvider(),
    providerKind,
    model: 'synthetic-test-model',
  };
}

describe('EvaluationWorkbench', () => {
  it('explains how to connect a provider and prevents runs without a model session', () => {
    render(<EvaluationWorkbench session={null} onRunningChange={vi.fn()} />);

    expect(screen.getByText(/no connected model session/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /run full benchmark/i })).toBeDisabled();
  });

  it('runs all ten cases through the supplied provider and exposes the review workflow', async () => {
    const onRunningChange = vi.fn();
    render(
      <EvaluationWorkbench session={createSession()} onRunningChange={onRunningChange} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /run full benchmark/i }));

    expect(await screen.findByText('100%')).toBeInTheDocument();
    expect(screen.getByText('10 / 10')).toBeInTheDocument();
    expect(screen.getAllByText('Schema valid')).toHaveLength(10);
    expect(screen.getByText(/human review criteria/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Intent fidelity')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /download review record/i }),
    ).toBeEnabled();
    expect(onRunningChange).toHaveBeenNthCalledWith(1, true);
    await waitFor(() => expect(onRunningChange).toHaveBeenLastCalledWith(false));
  });

  it('requires a separate acknowledgement before sending synthetic cases to OpenRouter', async () => {
    render(
      <EvaluationWorkbench
        session={createSession('openrouter')}
        onRunningChange={vi.fn()}
      />,
    );
    const runButton = screen.getByRole('button', { name: /run full benchmark/i });

    expect(runButton).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/i understand that running this benchmark/i));
    expect(runButton).toBeEnabled();

    fireEvent.click(runButton);
    expect(await screen.findByText('100%')).toBeInTheDocument();
  });

  it('resets prior results and hosted acknowledgement when the provider session changes', async () => {
    const onRunningChange = vi.fn();
    const { rerender } = render(
      <EvaluationWorkbench
        session={createSession('openrouter')}
        onRunningChange={onRunningChange}
      />,
    );

    fireEvent.click(screen.getByLabelText(/i understand that running this benchmark/i));
    fireEvent.click(screen.getByRole('button', { name: /run full benchmark/i }));
    expect(await screen.findByText('100%')).toBeInTheDocument();

    rerender(
      <EvaluationWorkbench
        session={createSession('ollama')}
        onRunningChange={onRunningChange}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByText('100%')).not.toBeInTheDocument();
    });
  });
});
