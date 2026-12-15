import { useEffect, useId, useRef, useState } from 'react';
import { ModelProviderError } from '../../application/ports/model-provider';
import {
  explainOption,
  type OptionExplanation,
  type OptionExplanationContext,
} from '../../application/use-cases/explain-option';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';

interface OptionExplanationButtonProps {
  context: OptionExplanationContext;
  session: EvaluationProviderSession | null;
  hostedDisclosureAccepted: boolean;
}

function fitLabel(value: OptionExplanation['fitAssessment']): string {
  switch (value) {
    case 'strong_fit':
      return 'Strong fit for the stated context';
    case 'conditional_fit':
      return 'Conditional fit';
    case 'weak_fit':
      return 'Weak fit for the stated context';
    case 'insufficient_context':
      return 'Not enough context to assess fit';
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof ModelProviderError) {
    return error.message;
  }
  return error instanceof Error ? error.message : 'The option could not be explained.';
}

export function OptionExplanationButton({
  context,
  session,
  hostedDisclosureAccepted,
}: OptionExplanationButtonProps) {
  const [isExplaining, setIsExplaining] = useState(false);
  const [explanation, setExplanation] = useState<OptionExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestController = useRef<AbortController | null>(null);
  const resultId = 'option-explanation-' + useId().replace(/:/g, '');
  const hostedConsentRequired = session?.providerKind === 'openrouter' && !hostedDisclosureAccepted;
  const disabledReason = !session
    ? 'Connect Ollama or OpenRouter in Analysis to explain options.'
    : hostedConsentRequired
      ? 'Accept the OpenRouter data-sharing disclosure in Analysis before requesting an explanation.'
      : undefined;

  useEffect(
    () => () => {
      requestController.current?.abort();
    },
    [],
  );

  const contextFingerprint = JSON.stringify(context);

  useEffect(() => {
    requestController.current?.abort();
    requestController.current = null;
    setIsExplaining(false);
    setExplanation(null);
    setError(null);
  }, [
    contextFingerprint,
    session?.provider,
    session?.providerKind,
    session?.model,
    hostedDisclosureAccepted,
  ]);

  async function handleExplain(): Promise<void> {
    if (!session || hostedConsentRequired || isExplaining) {
      return;
    }

    const controller = new AbortController();
    requestController.current = controller;
    setIsExplaining(true);
    setExplanation(null);
    setError(null);

    try {
      const result = await explainOption({
        provider: session.provider,
        model: session.model,
        context,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setExplanation(result);
      }
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(errorMessage(requestError));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
        setIsExplaining(false);
      }
    }
  }

  function handleCancel(): void {
    requestController.current?.abort();
    requestController.current = null;
    setIsExplaining(false);
  }

  return (
    <div className="option-explanation-control">
      <div className="workspace-actions">
        <button
          className="button button-small button-quiet"
          disabled={Boolean(disabledReason) || isExplaining}
          onClick={() => void handleExplain()}
          title={disabledReason}
          type="button"
        >
          {isExplaining ? 'Explaining…' : 'Explain this option'}
        </button>
        {isExplaining && (
          <button className="button button-small button-quiet" onClick={handleCancel} type="button">
            Cancel
          </button>
        )}
      </div>
      {!session && <p className="workspace-hint">{disabledReason}</p>}
      {hostedConsentRequired && <p className="workspace-hint">{disabledReason}</p>}
      {error && (
        <p className="export-feedback export-feedback-error" role="alert">
          {error}
        </p>
      )}
      {explanation && (
        <section
          className="workspace-hint option-explanation-result"
          id={resultId}
          aria-live="polite"
        >
          <div className="workspace-item-meta">
            <strong>Option explanation</strong>
            <span className="provenance-chip">{fitLabel(explanation.fitAssessment)}</span>
          </div>
          <p>{explanation.explanation}</p>
          <p>
            <strong>When it fits</strong>
          </p>
          {explanation.bestFitWhen.length > 0 ? (
            <ul>
              {explanation.bestFitWhen.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No specific fit conditions were established from the supplied context.</p>
          )}
          <p>
            <strong>Trade-offs and risks</strong>
          </p>
          {explanation.tradeoffsAndRisks.length > 0 ? (
            <ul>
              {explanation.tradeoffsAndRisks.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No additional trade-offs were identified.</p>
          )}
          <p>
            <strong>Unknowns to verify</strong>
          </p>
          {explanation.unknownsToVerify.length > 0 ? (
            <ul>
              {explanation.unknownsToVerify.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>No additional unknowns were identified.</p>
          )}
          <p>
            <strong>Fit assessment</strong>
          </p>
          <p>{explanation.fitRationale}</p>
          <p className="workspace-copy">
            AI-generated analysis of the supplied option context. It does not select or approve this
            option, and it is not saved to project data.
          </p>
        </section>
      )}
    </div>
  );
}
