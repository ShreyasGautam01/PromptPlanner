import { useEffect, useRef, useState } from 'react';
import { ModelProviderError } from '../../application/ports/model-provider';
import {
  compareImplementationApproaches,
  type ApproachComparison,
  type ApproachComparisonContext,
} from '../../application/use-cases/compare-approaches';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';

interface ApproachComparisonButtonProps {
  context: ApproachComparisonContext;
  session: EvaluationProviderSession | null;
  hostedDisclosureAccepted: boolean;
}

function fitLabel(value: ApproachComparison['optionSummaries'][number]['fitAssessment']): string {
  switch (value) {
    case 'strong_fit':
      return 'Strong fit';
    case 'conditional_fit':
      return 'Conditional fit';
    case 'weak_fit':
      return 'Weak fit';
    case 'insufficient_context':
      return 'Insufficient context';
  }
}

function recommendationLabel(
  comparison: ApproachComparison,
  context: ApproachComparisonContext,
): string {
  const recommendation = comparison.recommendation;
  if (recommendation.outcome === 'no_clear_winner') {
    return 'No clear winner';
  }
  if (recommendation.outcome === 'insufficient_context') {
    return 'Insufficient context to recommend an approach';
  }

  const option = context.options.find((item) => item.optionKey === recommendation.optionKey);
  return option ? 'Qualified preference: ' + option.label : 'Qualified preference';
}

function errorMessage(error: unknown): string {
  if (error instanceof ModelProviderError) {
    return error.message;
  }
  return error instanceof Error ? error.message : 'The approaches could not be compared.';
}

export function ApproachComparisonButton({
  context,
  session,
  hostedDisclosureAccepted,
}: ApproachComparisonButtonProps) {
  const [isComparing, setIsComparing] = useState(false);
  const [comparison, setComparison] = useState<ApproachComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestController = useRef<AbortController | null>(null);
  const hostedConsentRequired = session?.providerKind === 'openrouter' && !hostedDisclosureAccepted;
  const disabledReason = !session
    ? 'Connect Ollama or OpenRouter in Analysis to compare approaches.'
    : hostedConsentRequired
      ? 'Accept the OpenRouter data-sharing disclosure in Analysis before comparing approaches.'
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
    setIsComparing(false);
    setComparison(null);
    setError(null);
  }, [
    contextFingerprint,
    session?.provider,
    session?.providerKind,
    session?.model,
    hostedDisclosureAccepted,
  ]);

  async function handleCompare(): Promise<void> {
    if (!session || hostedConsentRequired || isComparing) {
      return;
    }

    const controller = new AbortController();
    requestController.current = controller;
    setIsComparing(true);
    setComparison(null);
    setError(null);

    try {
      const result = await compareImplementationApproaches({
        provider: session.provider,
        model: session.model,
        context,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setComparison(result);
      }
    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(errorMessage(requestError));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
        setIsComparing(false);
      }
    }
  }

  function handleCancel(): void {
    requestController.current?.abort();
    requestController.current = null;
    setIsComparing(false);
  }

  function optionLabel(optionKey: string): string {
    return (
      context.options.find((option) => option.optionKey === optionKey)?.label ?? 'Unknown option'
    );
  }

  return (
    <div className="approach-comparison-control">
      <div className="workspace-actions">
        <button
          className="button button-small button-quiet"
          disabled={Boolean(disabledReason) || isComparing}
          onClick={() => void handleCompare()}
          title={disabledReason}
          type="button"
        >
          {isComparing ? 'Comparing…' : 'Compare approaches'}
        </button>
        {isComparing && (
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
      {comparison && (
        <section
          className="workspace-hint approach-comparison-result"
          aria-live="polite"
          aria-label="Implementation approach comparison"
        >
          <div className="workspace-item-meta">
            <strong>Approach comparison</strong>
            <span className="provenance-chip">
              {comparison.recommendation.confidence} confidence
            </span>
          </div>
          <p>{comparison.summary}</p>

          <section className="approach-comparison-section">
            <h4>Side-by-side criteria</h4>
            <div
              className="approach-comparison-table-wrap"
              role="region"
              aria-label="Comparison criteria table"
              tabIndex={0}
            >
              <table className="approach-comparison-table">
                <thead>
                  <tr>
                    <th scope="col">Criterion</th>
                    {context.options.map((option) => (
                      <th scope="col" key={option.optionKey}>
                        {option.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.criteria.map((criterion) => (
                    <tr key={criterion.name}>
                      <th scope="row">
                        {criterion.name}
                        <span className="approach-comparison-importance">
                          {criterion.importance} importance
                        </span>
                      </th>
                      {context.options.map((option) => {
                        const assessment = criterion.assessments.find(
                          (item) => item.optionKey === option.optionKey,
                        );
                        return (
                          <td key={option.optionKey}>
                            {assessment?.assessment ?? 'No assessment supplied.'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="approach-comparison-section">
            <h4>Each approach</h4>
            {comparison.optionSummaries.map((summary) => (
              <div className="approach-comparison-criterion" key={summary.optionKey}>
                <div className="workspace-item-meta">
                  <strong>{optionLabel(summary.optionKey)}</strong>
                  <span className="provenance-chip">{fitLabel(summary.fitAssessment)}</span>
                </div>
                <p>{summary.fitRationale}</p>
                {summary.strengths.length > 0 && (
                  <>
                    <strong>Strengths</strong>
                    <ul>
                      {summary.strengths.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
                {summary.drawbacks.length > 0 && (
                  <>
                    <strong>Drawbacks</strong>
                    <ul>
                      {summary.drawbacks.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            ))}
          </section>

          {comparison.keyTradeoffs.length > 0 && (
            <section className="approach-comparison-section">
              <h4>Key trade-offs</h4>
              <ul>
                {comparison.keyTradeoffs.map((item, index) => (
                  <li key={index}>
                    <strong>{item.title}:</strong> {item.implication}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="approach-comparison-section">
            <h4>{recommendationLabel(comparison, context)}</h4>
            <p>{comparison.recommendation.rationale}</p>
            {comparison.recommendation.optionKey && (
              <p className="workspace-copy">
                This is an AI-generated analytical preference, not an approved project decision.
              </p>
            )}
          </section>

          {comparison.unknownsToVerify.length > 0 && (
            <section className="approach-comparison-section">
              <h4>Unknowns to verify</h4>
              <ul>
                {comparison.unknownsToVerify.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          <p className="workspace-copy">
            This comparison is based only on the supplied decision context and accepted
            requirements. It does not select an option or change project data.
          </p>
        </section>
      )}
    </div>
  );
}
