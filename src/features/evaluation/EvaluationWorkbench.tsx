import { useEffect, useRef, useState } from 'react';
import {
  BENCHMARK_CASES,
  BENCHMARK_VERSION,
  runBenchmark,
  type BenchmarkOperation,
  type BenchmarkProgress,
  type BenchmarkRunReport,
} from '../../evaluation/benchmark';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';

interface EvaluationWorkbenchProps {
  session: EvaluationProviderSession | null;
  onRunningChange: (running: boolean) => void;
}

interface RatingDimension {
  id: string;
  label: string;
}

interface CaseReview {
  ratings: Record<string, number>;
  evidenceNotes: Record<string, string>;
  confidence: '' | 'low' | 'medium' | 'high';
  notes: string;
}

const RATING_DIMENSIONS: Record<BenchmarkOperation, readonly RatingDimension[]> = {
  'intent-analysis': [
    { id: 'intent_fidelity', label: 'Intent fidelity' },
    { id: 'requirement_coverage', label: 'Requirement coverage' },
    { id: 'scope_discipline', label: 'Scope discipline' },
    { id: 'uncertainty_handling', label: 'Uncertainty handling' },
    { id: 'specificity', label: 'Specificity' },
  ],
  'gap-analysis': [
    { id: 'decision_value', label: 'Decision value' },
    { id: 'contextual_relevance', label: 'Contextual relevance' },
    { id: 'novelty', label: 'Novelty' },
    { id: 'prioritization', label: 'Prioritization' },
    { id: 'option_quality', label: 'Option quality' },
    { id: 'coverage_balance', label: 'Coverage balance' },
  ],
  'consistency-check': [
    { id: 'contradiction_precision', label: 'Contradiction precision' },
    { id: 'conflict_coverage', label: 'Conflict coverage' },
    { id: 'evidence_explanation', label: 'Evidence and explanation' },
    { id: 'reference_grounding', label: 'Reference grounding' },
    { id: 'severity_calibration', label: 'Severity calibration' },
    { id: 'resolution_neutrality', label: 'Resolution neutrality' },
  ],
};

const RATING_OPTIONS = [
  { value: 1, label: '1 — Poor' },
  { value: 2, label: '2 — Weak' },
  { value: 3, label: '3 — Adequate' },
  { value: 4, label: '4 — Strong' },
  { value: 5, label: '5 — Excellent' },
] as const;

function createEmptyReview(): CaseReview {
  return { ratings: {}, evidenceNotes: {}, confidence: '', notes: '' };
}

function formatDuration(value: number | undefined): string {
  return value === undefined ? 'Not reported' : value.toLocaleString() + ' ms';
}

function formatTokens(value: number | null | undefined): string {
  return value === null || value === undefined ? 'Not reported' : value.toLocaleString();
}

function downloadReviewRecord(
  report: BenchmarkRunReport,
  reviews: Record<string, CaseReview>,
): void {
  const record = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    benchmarkVersion: report.benchmarkVersion,
    providerId: report.providerId,
    requestedModel: report.requestedModel,
    report,
    cases: BENCHMARK_CASES.map((benchmarkCase) => ({
      id: benchmarkCase.id,
      operation: benchmarkCase.operation,
      taskCategory: benchmarkCase.project.taskCategory,
      title: benchmarkCase.title,
      purpose: benchmarkCase.purpose,
      originalRequest: benchmarkCase.project.originalRequest,
      projectContext: benchmarkCase.project,
      reviewCriteria: benchmarkCase.reviewCriteria,
      review: reviews[benchmarkCase.id] ?? createEmptyReview(),
    })),
  };
  const blob = new Blob([JSON.stringify(record, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download =
    'promptplanner-evaluation-' +
    report.benchmarkVersion +
    '-' +
    new Date(report.startedAt).toISOString().slice(0, 10) +
    '.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function EvaluationWorkbench({ session, onRunningChange }: EvaluationWorkbenchProps) {
  const [report, setReport] = useState<BenchmarkRunReport | null>(null);
  const [reviews, setReviews] = useState<Record<string, CaseReview>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [hostedDisclosureAccepted, setHostedDisclosureAccepted] = useState(false);
  const [progress, setProgress] = useState<BenchmarkProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const previousSessionRef = useRef(session);

  useEffect(() => {
    if (previousSessionRef.current !== session) {
      previousSessionRef.current = session;
      setHostedDisclosureAccepted(false);
      setReport(null);
      setReviews({});
      setProgress(null);
      setErrorMessage(null);
    }
  }, [session]);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const sessionIsReady = Boolean(session?.model && session.provider);
  const hostedAcknowledgementRequired = session?.providerKind === 'openrouter';
  const canRun =
    sessionIsReady && (!hostedAcknowledgementRequired || hostedDisclosureAccepted) && !isRunning;

  function updateReview(caseId: string, update: (current: CaseReview) => CaseReview) {
    setReviews((current) => ({
      ...current,
      [caseId]: update(current[caseId] ?? createEmptyReview()),
    }));
  }

  async function handleRunBenchmark() {
    if (!session || !canRun) {
      return;
    }

    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setIsRunning(true);
    onRunningChange(true);
    setReport(null);
    setReviews({});
    setProgress(null);
    setErrorMessage(null);

    try {
      const nextReport = await runBenchmark(session.provider, {
        model: session.model,
        signal: controller.signal,
        onCaseStart: (nextProgress) => setProgress(nextProgress),
      });
      setReport(nextReport);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'The benchmark could not be completed. Check the provider connection and try again.',
      );
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      setIsRunning(false);
      onRunningChange(false);
    }
  }

  function handleCancel() {
    controllerRef.current?.abort();
  }

  const resultsById = new Map(report?.results.map((result) => [result.caseId, result]) ?? []);
  const runButtonLabel = isRunning
    ? 'Running benchmark…'
    : `Run full benchmark · ${BENCHMARK_CASES.length} requests`;

  return (
    <section className="workspace-panel evaluation-workbench" aria-labelledby="evaluation-title">
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Model quality · PP-018</span>
          <h2 id="evaluation-title">Evaluation workbench</h2>
        </div>
        <span className="project-count">{BENCHMARK_VERSION}</span>
      </div>

      <p className="workspace-copy">
        Run the fixed synthetic benchmark against the model connected above. Each case uses the same
        application use case as normal analysis. Automatic validation checks structure and
        references; the rubric below it is for your own semantic review.
      </p>

      {sessionIsReady ? (
        <div className="evaluation-session">
          <span className="status-chip status-accepted">
            {session?.providerKind === 'openrouter' ? 'Hosted provider' : 'Local provider'}
          </span>
          <span className="evaluation-session-model">
            {session?.providerKind === 'openrouter' ? 'OpenRouter' : 'Ollama'} · {session?.model}
          </span>
        </div>
      ) : (
        <div className="workspace-empty evaluation-not-connected">
          <h3>No connected model session</h3>
          <p>
            Configure a provider, check its connection, and select a model in the AI analysis
            controls above. The workbench reuses that in-memory session.
          </p>
        </div>
      )}

      {hostedAcknowledgementRequired && (
        <div className="evaluation-disclosure">
          <p className="workspace-hint">
            This benchmark sends {BENCHMARK_CASES.length} synthetic test prompts and their
            synthetic project contexts to OpenRouter and the selected upstream model provider. It
            does not send the project currently open in this workspace. Provider usage may incur
            charges; PromptPlanner does not estimate cost. Review the upstream data policy before
            proceeding.
          </p>
          <label className="openrouter-consent" htmlFor="evaluation-hosted-consent">
            <input
              id="evaluation-hosted-consent"
              type="checkbox"
              checked={hostedDisclosureAccepted}
              disabled={!sessionIsReady || isRunning}
              onChange={(event) => setHostedDisclosureAccepted(event.target.checked)}
            />
            <span>
              I understand that running this benchmark sends its synthetic prompts and contexts to
              OpenRouter and its selected upstream model provider.
            </span>
          </label>
        </div>
      )}

      <p className="workspace-hint evaluation-run-warning">
        A full run makes {BENCHMARK_CASES.length} sequential generation requests, one per case,
        with no automatic retries. Local models may use substantial system resources.
        Cancelling stops later cases, but cannot guarantee that an already-started hosted request
        or charge is stopped.
      </p>

      <div className="evaluation-actions">
        <button
          className="button button-primary"
          disabled={!canRun}
          onClick={() => void handleRunBenchmark()}
          type="button"
        >
          {runButtonLabel}
        </button>
        {isRunning && (
          <button className="button button-quiet" onClick={handleCancel} type="button">
            Cancel benchmark
          </button>
        )}
        {report && (
          <>
            <button
              className="button button-quiet"
              onClick={() => downloadReviewRecord(report, reviews)}
              type="button"
            >
              Download review record (.json)
            </button>
            <button
              className="button button-quiet"
              onClick={() => {
                setReport(null);
                setReviews({});
                setProgress(null);
                setErrorMessage(null);
              }}
              type="button"
            >
              Clear results
            </button>
          </>
        )}
      </div>

      {isRunning && progress && (
        <p className="evaluation-progress" role="status" aria-live="polite">
          Running case {progress.index} of {progress.total}: {progress.caseId}
        </p>
      )}

      {errorMessage && (
        <p className="export-feedback export-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}

      {report && (
        <div className="evaluation-results">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Automatic measurements</span>
              <h3>Run summary</h3>
            </div>
            <span className="project-count">
              {report.summary.casesAttempted}/{BENCHMARK_CASES.length}
            </span>
          </div>

          {report.cancelled && (
            <p className="evaluation-cancelled" role="status">
              Run cancelled after {report.summary.casesAttempted} of {BENCHMARK_CASES.length} cases.
              Completed results remain available for review.
            </p>
          )}

          <div className="evaluation-summary-grid">
            <div className="evaluation-metric">
              <span>Application validation</span>
              <strong>{report.summary.validationPassRate}%</strong>
            </div>
            <div className="evaluation-metric">
              <span>Passed / attempted</span>
              <strong>
                {report.summary.casesPassed} / {report.summary.casesAttempted}
              </strong>
            </div>
            <div className="evaluation-metric">
              <span>Mean provider latency</span>
              <strong>{formatDuration(report.summary.meanProviderLatencyMs ?? undefined)}</strong>
            </div>
            <div className="evaluation-metric">
              <span>Input / output tokens</span>
              <strong>
                {formatTokens(report.summary.inputTokens)} /{' '}
                {formatTokens(report.summary.outputTokens)}
              </strong>
            </div>
          </div>

          <p className="workspace-hint">
            Provider: {report.providerId} · Requested model: {report.requestedModel} · Benchmark
            version: {report.benchmarkVersion}. A validation pass only means the output satisfied
            the current application schema and reference checks; it is not a semantic quality score.
          </p>

          <div className="evaluation-case-list">
            {BENCHMARK_CASES.map((benchmarkCase) => {
              const result = resultsById.get(benchmarkCase.id);
              const review = reviews[benchmarkCase.id] ?? createEmptyReview();
              const dimensions = RATING_DIMENSIONS[benchmarkCase.operation];
              const ratedCount = dimensions.filter(
                (dimension) => review.ratings[dimension.id] !== undefined,
              ).length;

              return (
                <article className="evaluation-case-card" key={benchmarkCase.id}>
                  <div className="workspace-panel-heading">
                    <div>
                      <span className="section-kicker">
                        {benchmarkCase.operation.replace(/-/g, ' ')} ·{' '}
                        {benchmarkCase.project.taskCategory.replace(/_/g, ' ')}
                      </span>
                      <h3>{benchmarkCase.title}</h3>
                    </div>
                    <span
                      className={
                        result
                          ? result.applicationValidationPassed
                            ? 'status-chip status-accepted'
                            : 'status-chip status-rejected'
                          : 'status-chip status-deferred'
                      }
                    >
                      {result
                        ? result.applicationValidationPassed
                          ? 'Schema valid'
                          : 'Validation failed'
                        : report.cancelled
                          ? 'Not run'
                          : 'Pending'}
                    </span>
                  </div>

                  <p className="workspace-copy">{benchmarkCase.purpose}</p>
                  <p className="evaluation-case-id">{benchmarkCase.id}</p>

                  <details className="evaluation-details">
                    <summary>View synthetic request and project context</summary>
                    <pre>{JSON.stringify(benchmarkCase.project, null, 2)}</pre>
                  </details>

                  <div className="evaluation-criteria">
                    <h4>Human review criteria</h4>
                    <ul>
                      {benchmarkCase.reviewCriteria.map((criterion) => (
                        <li key={criterion}>{criterion}</li>
                      ))}
                    </ul>
                  </div>

                  {result && (
                    <div className="evaluation-result-meta">
                      <span>Model: {result.model}</span>
                      <span>Provider call: {formatDuration(result.providerLatencyMs)}</span>
                      <span>Case duration: {formatDuration(result.caseDurationMs)}</span>
                      <span>
                        Tokens: {formatTokens(result.usage?.inputTokens)} in /{' '}
                        {formatTokens(result.usage?.outputTokens)} out
                      </span>
                      {result.finishReason && <span>Finish: {result.finishReason}</span>}
                      {result.errorCode && <span>Error: {result.errorCode}</span>}
                    </div>
                  )}

                  {result?.output ? (
                    <details className="evaluation-details">
                      <summary>View validated model output</summary>
                      <pre>{JSON.stringify(result.output, null, 2)}</pre>
                    </details>
                  ) : result ? (
                    <p className="workspace-hint">
                      No output is available for review because the case did not produce a validated
                      application result. The report retains only the normalized error code, not the
                      raw provider response.
                    </p>
                  ) : (
                    <p className="workspace-hint">
                      This case was not attempted in the completed run.
                    </p>
                  )}

                  {result?.output && (
                    <div className="evaluation-review">
                      <div className="workspace-panel-heading">
                        <div>
                          <span className="section-kicker">Human review</span>
                          <h4>Rate the semantic quality</h4>
                        </div>
                        <span className="project-count">
                          {ratedCount}/{dimensions.length}
                        </span>
                      </div>

                      {dimensions.map((dimension) => {
                        const score = review.ratings[dimension.id];
                        const needsEvidence = score === 1 || score === 2 || score === 5;

                        return (
                          <div className="evaluation-rating-row" key={dimension.id}>
                            <label
                              className="field-label"
                              htmlFor={'evaluation-rating-' + benchmarkCase.id + '-' + dimension.id}
                            >
                              {dimension.label}
                            </label>
                            <select
                              id={'evaluation-rating-' + benchmarkCase.id + '-' + dimension.id}
                              value={score === undefined ? '' : String(score)}
                              onChange={(event) => {
                                const value = Number(event.target.value);
                                updateReview(benchmarkCase.id, (current) => {
                                  const ratings = { ...current.ratings };
                                  const evidenceNotes = { ...current.evidenceNotes };
                                  if (event.target.value === '') {
                                    delete ratings[dimension.id];
                                  } else {
                                    ratings[dimension.id] = value;
                                  }
                                  if (
                                    !needsEvidence ||
                                    (value !== 1 && value !== 2 && value !== 5)
                                  ) {
                                    delete evidenceNotes[dimension.id];
                                  }
                                  return { ...current, ratings, evidenceNotes };
                                });
                              }}
                            >
                              <option value="">Not rated</option>
                              {RATING_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                            {needsEvidence && (
                              <textarea
                                aria-label={'Evidence note: ' + dimension.label}
                                className="evaluation-evidence-note"
                                maxLength={2000}
                                onChange={(event) =>
                                  updateReview(benchmarkCase.id, (current) => ({
                                    ...current,
                                    evidenceNotes: {
                                      ...current.evidenceNotes,
                                      [dimension.id]: event.target.value,
                                    },
                                  }))
                                }
                                placeholder="Record the evidence supporting this rating."
                                rows={2}
                                value={review.evidenceNotes[dimension.id] ?? ''}
                              />
                            )}
                          </div>
                        );
                      })}

                      <div className="form-field">
                        <label
                          className="field-label"
                          htmlFor={'evaluation-confidence-' + benchmarkCase.id}
                        >
                          Reviewer confidence
                        </label>
                        <select
                          id={'evaluation-confidence-' + benchmarkCase.id}
                          value={review.confidence}
                          onChange={(event) =>
                            updateReview(benchmarkCase.id, (current) => ({
                              ...current,
                              confidence: event.target.value as CaseReview['confidence'],
                            }))
                          }
                        >
                          <option value="">Not recorded</option>
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      </div>
                      <label
                        className="field-label"
                        htmlFor={'evaluation-notes-' + benchmarkCase.id}
                      >
                        Case notes and observed defects
                      </label>
                      <textarea
                        id={'evaluation-notes-' + benchmarkCase.id}
                        className="evaluation-review-notes"
                        maxLength={5000}
                        onChange={(event) =>
                          updateReview(benchmarkCase.id, (current) => ({
                            ...current,
                            notes: event.target.value,
                          }))
                        }
                        placeholder="Record omissions, false additions, low-value questions, false positives/negatives, invalid links, or severity errors."
                        rows={3}
                        value={review.notes}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
