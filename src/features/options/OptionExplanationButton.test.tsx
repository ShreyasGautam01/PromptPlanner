import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import type { OptionExplanationContext } from '../../application/use-cases/explain-option';
import { OptionExplanationButton } from './OptionExplanationButton';

const context: OptionExplanationContext = {
  question: 'Where should study plans be stored?',
  context: 'The first release must work offline.',
  option: {
    label: 'IndexedDB',
    description: 'Structured browser storage.',
    advantages: ['Supports structured records.'],
    disadvantages: ['No automatic cross-device sync.'],
    tradeoffs: [],
  },
  alternatives: [
    {
      label: 'Hosted database',
      description: 'Store data remotely.',
      advantages: ['Cross-device access.'],
      disadvantages: ['Requires a backend.'],
      tradeoffs: [],
    },
  ],
  relatedAcceptedRequirements: ['Users can access study plans offline.'],
};

const output = {
  explanation: 'IndexedDB stores structured records in the current browser profile.',
  bestFitWhen: ['The first release must work offline.'],
  tradeoffsAndRisks: ['The browser profile is not automatically synchronized across devices.'],
  unknownsToVerify: ['Define how users back up their local data.'],
  fitAssessment: 'strong_fit' as const,
  fitRationale:
    'The accepted requirement prioritizes offline access and the first release has no backend.',
};

function makeSession(providerKind: 'ollama' | 'openrouter' = 'ollama'): EvaluationProviderSession {
  return {
    provider: new FakeModelProvider({ respond: () => output }),
    providerKind,
    model: 'fake-model',
  };
}

describe('OptionExplanationButton', () => {
  it('requires a connected provider before allowing an explanation', () => {
    render(
      <OptionExplanationButton context={context} session={null} hostedDisclosureAccepted={false} />,
    );

    expect(screen.getByRole('button', { name: 'Explain this option' })).toBeDisabled();
    expect(screen.getByText(/connect Ollama or OpenRouter in Analysis/i)).toBeInTheDocument();
  });

  it('requires explicit hosted consent before using OpenRouter', () => {
    render(
      <OptionExplanationButton
        context={context}
        session={makeSession('openrouter')}
        hostedDisclosureAccepted={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Explain this option' })).toBeDisabled();
    expect(
      screen.getByText(/accept the OpenRouter data-sharing disclosure in Analysis/i),
    ).toBeInTheDocument();
  });

  it('shows a validated explanation without invoking project persistence', async () => {
    const session = makeSession('openrouter');
    const respond = vi.spyOn(session.provider, 'generate');
    render(
      <OptionExplanationButton
        context={context}
        session={session}
        hostedDisclosureAccepted={true}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explain this option' }));

    expect(await screen.findByText('Option explanation')).toBeInTheDocument();
    expect(screen.getByText(output.explanation)).toBeInTheDocument();
    expect(screen.getByText('Strong fit for the stated context')).toBeInTheDocument();
    expect(screen.getByText(/does not select or approve this option/i)).toBeInTheDocument();
    expect(respond).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Save explanation/i })).not.toBeInTheDocument();
  });

  it('allows a configured local Ollama session without hosted consent', async () => {
    render(
      <OptionExplanationButton
        context={context}
        session={makeSession('ollama')}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explain this option' }));
    expect(await screen.findByText(output.explanation)).toBeInTheDocument();
  });

  it('reports provider failures without changing or saving project data', async () => {
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({ respond: () => ({ explanation: 'Incomplete output.' }) }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    render(
      <OptionExplanationButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explain this option' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /did not match the option-explanation schema/i,
      ),
    );
    expect(screen.queryByText('Option explanation')).not.toBeInTheDocument();
  });

  it('clears a completed explanation when its option context changes', async () => {
    const session = makeSession();
    const { rerender } = render(
      <OptionExplanationButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explain this option' }));
    expect(await screen.findByText('Option explanation')).toBeInTheDocument();

    rerender(
      <OptionExplanationButton
        context={{ ...context, context: 'The release now requires synchronization.' }}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    await waitFor(() => expect(screen.queryByText('Option explanation')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Explain this option' })).toBeEnabled();
  });

  it('aborts an in-flight explanation when its option context changes', async () => {
    const started = vi.fn();
    const aborted = vi.fn();
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({
        respond: (_request, signal) =>
          new Promise((_resolve, reject) => {
            started();
            signal.addEventListener(
              'abort',
              () => {
                aborted();
                reject(new Error('The request was aborted.'));
              },
              { once: true },
            );
          }),
      }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    const { rerender } = render(
      <OptionExplanationButton
        context={context}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explain this option' }));
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));

    rerender(
      <OptionExplanationButton
        context={{ ...context, option: { ...context.option, label: 'Updated storage choice' } }}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    await waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Explain this option' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Option explanation')).not.toBeInTheDocument();
  });
});
