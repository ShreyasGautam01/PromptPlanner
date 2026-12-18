import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  ModelProvider,
  ModelRequest,
  ModelResult,
} from '../../application/ports/model-provider';
import { BENCHMARK_CASES, BENCHMARK_VERSION } from '../../evaluation/benchmark';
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
    async generate<TInput, TOutput>(request: ModelRequest<TInput>): Promise<ModelResult<TOutput>> {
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

  it('runs every curated case through the supplied provider and exposes the review workflow', async () => {
    const onRunningChange = vi.fn();
    render(<EvaluationWorkbench session={createSession()} onRunningChange={onRunningChange} />);

    expect(screen.getByText(BENCHMARK_VERSION)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(BENCHMARK_CASES.length + ' requests') }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /run full benchmark/i }));

    expect(await screen.findByText('100%')).toBeInTheDocument();
    expect(
      screen.getByText(BENCHMARK_CASES.length + ' / ' + BENCHMARK_CASES.length),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Schema valid')).toHaveLength(BENCHMARK_CASES.length);
    expect(screen.getAllByText(/human review criteria/i)).toHaveLength(BENCHMARK_CASES.length);
    const intentAnalysisCaseCount = BENCHMARK_CASES.filter(
      (benchmarkCase) => benchmarkCase.operation === 'intent-analysis',
    ).length;
    expect(screen.getAllByLabelText('Intent fidelity')).toHaveLength(intentAnalysisCaseCount);
    expect(screen.getByRole('button', { name: /download review record/i })).toBeEnabled();
    expect(onRunningChange).toHaveBeenNthCalledWith(1, true);
    await waitFor(() => expect(onRunningChange).toHaveBeenLastCalledWith(false));
  }, 15_000);

  it('requires a separate acknowledgement before sending synthetic cases to OpenRouter', async () => {
    render(<EvaluationWorkbench session={createSession('openrouter')} onRunningChange={vi.fn()} />);
    const runButton = screen.getByRole('button', { name: /run full benchmark/i });

    expect(runButton).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/i understand that running this benchmark/i));
    expect(runButton).toBeEnabled();

    fireEvent.click(runButton);
    expect(await screen.findByText('100%')).toBeInTheDocument();
  }, 15_000);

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
      <EvaluationWorkbench session={createSession('ollama')} onRunningChange={onRunningChange} />,
    );

    await waitFor(() => {
      expect(screen.queryByText('100%')).not.toBeInTheDocument();
    });
  }, 15_000);
});
