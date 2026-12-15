import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import {
  COMPARE_APPROACHES_OPERATION,
  type ApproachComparison,
  type ApproachComparisonContext,
} from '../../application/use-cases/compare-approaches';
import { ApproachComparisonButton } from './ApproachComparisonButton';

const context: ApproachComparisonContext = {
  question: 'Which persistence approach should the first release use?',
  context: 'The release must work offline and has no operated backend.',
  options: [
    {
      optionKey: 'option-01',
      label: 'IndexedDB',
      description: 'Structured storage in the current browser profile.',
      advantages: ['Supports structured records.'],
      disadvantages: ['Does not synchronize across devices.'],
      complexity: 'medium',
    },
    {
      optionKey: 'option-02',
      label: 'Hosted database',
      description: 'Store plans in a remote database.',
      advantages: ['Can support cross-device access.'],
      disadvantages: ['Requires an operated backend.'],
      complexity: 'high',
    },
  ],
  relatedAcceptedRequirements: ['Users can create and review plans without a network connection.'],
  decisionStatus: 'pending',
};

const output: ApproachComparison = {
  summary: 'IndexedDB better matches the immediate offline constraint; hosting adds operations.',
  criteria: [
    {
      name: 'Offline use',
      importance: 'critical',
      assessments: [
        { optionKey: 'option-01', assessment: 'Works locally in the browser profile.' },
        { optionKey: 'option-02', assessment: 'Requires additional client-side offline behavior.' },
      ],
    },
  ],
  optionSummaries: [
    {
      optionKey: 'option-01',
      strengths: ['Supports structured local data.'],
      drawbacks: ['No automatic device synchronization.'],
      fitAssessment: 'strong_fit',
      fitRationale: 'It matches the offline-first requirement.',
    },
    {
      optionKey: 'option-02',
      strengths: ['Can support cross-device access.'],
      drawbacks: ['Requires a backend and security work.'],
      fitAssessment: 'weak_fit',
      fitRationale: 'It conflicts with the current no-backend constraint.',
    },
  ],
  keyTradeoffs: [
    {
      title: 'Local control versus synchronization',
      implication:
        'Local storage reduces server operations but does not synchronize automatically.',
    },
  ],
  unknownsToVerify: ['Confirm expected backup and restore behavior.'],
  recommendation: {
    outcome: 'preferred_option',
    optionKey: 'option-01',
    rationale: 'IndexedDB best matches the accepted offline requirement.',
    confidence: 'moderate',
  },
};

function makeSession(providerKind: 'ollama' | 'openrouter' = 'ollama'): EvaluationProviderSession {
  return {
    provider: new FakeModelProvider({ respond: () => output }),
    providerKind,
    model: 'fake-model',
  };
}

describe('ApproachComparisonButton', () => {
  it('requires a connected provider before allowing a comparison', () => {
    render(
      <ApproachComparisonButton
        context={context}
        session={null}
        hostedDisclosureAccepted={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Compare approaches' })).toBeDisabled();
    expect(screen.getByText(/connect Ollama or OpenRouter in Analysis/i)).toBeInTheDocument();
  });

  it('requires the existing hosted-data disclosure for OpenRouter', () => {
    render(
      <ApproachComparisonButton
        context={context}
        session={makeSession('openrouter')}
        hostedDisclosureAccepted={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Compare approaches' })).toBeDisabled();
    expect(
      screen.getByText(/accept the OpenRouter data-sharing disclosure in Analysis/i),
    ).toBeInTheDocument();
  });

  it('renders the side-by-side comparison without saving or selecting an option', async () => {
    const session = makeSession();
    const generate = vi.spyOn(session.provider, 'generate');
    render(
      <ApproachComparisonButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Compare approaches' }));

    expect(await screen.findByText('Approach comparison')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Offline use/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'IndexedDB' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Hosted database' })).toBeInTheDocument();
    expect(screen.getByText('Qualified preference: IndexedDB')).toBeInTheDocument();
    expect(screen.getByText(/not an approved project decision/i)).toBeInTheDocument();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /save comparison/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /select IndexedDB/i })).not.toBeInTheDocument();
  });

  it('allows a no-clear-winner result without manufacturing a preferred option', async () => {
    const noWinner: ApproachComparison = {
      ...output,
      recommendation: {
        outcome: 'no_clear_winner',
        optionKey: null,
        rationale: 'The two approaches have balanced trade-offs in the supplied context.',
        confidence: 'low',
      },
    };
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({ respond: () => noWinner }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    render(
      <ApproachComparisonButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Compare approaches' }));

    expect(await screen.findByText('No clear winner')).toBeInTheDocument();
    expect(screen.getByText(noWinner.recommendation.rationale)).toBeInTheDocument();
    expect(screen.queryByText(/Qualified preference:/)).not.toBeInTheDocument();
  });

  it('reports provider failures without changing project data', async () => {
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({ respond: () => ({ summary: 'Incomplete.' }) }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    render(
      <ApproachComparisonButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Compare approaches' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /did not match the approach-comparison schema/i,
      ),
    );
    expect(screen.queryByText('Approach comparison')).not.toBeInTheDocument();
  });

  it('clears a completed comparison when decision context changes', async () => {
    const session = makeSession();
    const { rerender } = render(
      <ApproachComparisonButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Compare approaches' }));
    expect(await screen.findByText('Approach comparison')).toBeInTheDocument();

    rerender(
      <ApproachComparisonButton
        context={{ ...context, context: 'The release now requires synchronization.' }}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    await waitFor(() => expect(screen.queryByText('Approach comparison')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Compare approaches' })).toBeEnabled();
  });

  it('aborts an in-flight comparison when decision context changes', async () => {
    const started = vi.fn();
    const aborted = vi.fn();
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({
        respond: (request, signal) => {
          if (request.operation !== COMPARE_APPROACHES_OPERATION) {
            throw new Error('Unexpected operation.');
          }
          return new Promise((resolve) => {
            started();
            signal.addEventListener(
              'abort',
              () => {
                aborted();
                resolve(output);
              },
              { once: true },
            );
          });
        },
      }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    const { rerender } = render(
      <ApproachComparisonButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Compare approaches' }));
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));

    rerender(
      <ApproachComparisonButton
        context={{ ...context, options: context.options.slice().reverse() }}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    await waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Compare approaches' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Approach comparison')).not.toBeInTheDocument();
  });
});
