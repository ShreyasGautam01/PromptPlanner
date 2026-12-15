import { useState } from 'react';
import {
  answerQuestion,
  deferQuestion,
  skipQuestion,
  type DomainCommandContext,
} from '../../domain/project/project.commands';
import type { ClarificationQuestion, ProjectBrief } from '../../domain/project/project.schema';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import { buildClarificationOptionContext } from '../../application/use-cases/explain-option';
import { OptionExplanationButton } from '../options/OptionExplanationButton';

interface ClarificationPanelProps {
  project: ProjectBrief;
  isSaving: boolean;
  onSave: (nextProject: ProjectBrief) => Promise<boolean>;
  session?: EvaluationProviderSession | null;
  hostedDisclosureAccepted?: boolean;
}

interface AnswerDraft {
  selectedOptionIds: string[];
  text: string;
}

function commandContext(): DomainCommandContext {
  return { actor: 'user', now: new Date().toISOString() };
}

function questionPriorityScore(question: ClarificationQuestion): number {
  return (
    question.priority.impact * 3 + question.priority.dependency * 2 + question.priority.uncertainty
  );
}

function initialDraft(question: ClarificationQuestion): AnswerDraft {
  return {
    selectedOptionIds: question.response?.selectedOptionIds ?? [],
    text: question.response?.text ?? '',
  };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'The clarification could not be saved. Please try again.';
}

export function ClarificationPanel({
  project,
  isSaving,
  onSave,
  session = null,
  hostedDisclosureAccepted = false,
}: ClarificationPanelProps) {
  const [drafts, setDrafts] = useState<Record<string, AnswerDraft>>({});
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const orderedQuestions = [...project.questions].sort(
    (left, right) =>
      questionPriorityScore(right) - questionPriorityScore(left) ||
      right.priority.impact - left.priority.impact ||
      right.priority.dependency - left.priority.dependency ||
      right.priority.uncertainty - left.priority.uncertainty,
  );
  const unresolvedCount = project.questions.filter(
    (question) => question.status === 'open' || question.status === 'deferred',
  ).length;

  function getDraft(question: ClarificationQuestion): AnswerDraft {
    return drafts[question.id] ?? initialDraft(question);
  }

  function updateDraft(question: ClarificationQuestion, patch: Partial<AnswerDraft>): void {
    setDrafts((current) => ({
      ...current,
      [question.id]: {
        ...(current[question.id] ?? initialDraft(question)),
        ...patch,
      },
    }));
  }

  function clearDraft(questionId: string): void {
    setDrafts((current) => {
      const next = { ...current };
      delete next[questionId];
      return next;
    });
  }

  async function persistQuestionChange(
    question: ClarificationQuestion,
    command: () => ProjectBrief,
    afterSave?: () => void,
  ): Promise<void> {
    setErrorMessage(null);
    setBusyQuestionId(question.id);

    try {
      const nextProject = command();
      const saved = await onSave(nextProject);

      if (saved) {
        afterSave?.();
      } else {
        setErrorMessage(
          'The change was not saved. Your previous project revision is still intact; retry after resolving the storage error.',
        );
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyQuestionId(null);
    }
  }

  async function saveAnswer(
    question: ClarificationQuestion,
    selectedOptionIds?: string[],
  ): Promise<void> {
    const draft = getDraft(question);
    const selected = selectedOptionIds ?? draft.selectedOptionIds;
    const text = draft.text.trim();

    if (question.responseType === 'free_text' && !text) {
      setErrorMessage('Enter an answer before saving this question.');
      return;
    }

    if (selected.length === 0 && !text) {
      setErrorMessage('Choose at least one option or provide a custom answer.');
      return;
    }

    await persistQuestionChange(
      question,
      () =>
        answerQuestion(
          project,
          question.id,
          {
            ...(selected.length > 0 ? { selectedOptionIds: selected } : {}),
            ...(text ? { text } : {}),
          },
          commandContext(),
        ),
      () => {
        setEditingQuestionId(null);
        clearDraft(question.id);
      },
    );
  }

  function toggleOption(question: ClarificationQuestion, optionId: string, checked: boolean): void {
    const current = getDraft(question).selectedOptionIds;
    const next =
      question.responseType === 'multiple_choice'
        ? checked
          ? [...current, optionId]
          : current.filter((id) => id !== optionId)
        : checked
          ? [optionId]
          : [];

    updateDraft(question, { selectedOptionIds: next });
  }

  function renderQuestion(question: ClarificationQuestion) {
    const draft = getDraft(question);
    const isEditing =
      question.status === 'open' ||
      question.status === 'deferred' ||
      editingQuestionId === question.id;
    const isBusy = isSaving || busyQuestionId === question.id;
    const renderReadOnlyOptions = () =>
      question.options.length > 0 ? (
        <div className="clarification-readonly-options">
          {question.options.map((option) => (
            <div className="workspace-hint" key={option.id}>
              <p>
                <strong>{option.label}</strong>
                {option.description ? ': ' + option.description : ''}
              </p>
              {option.tradeoffs.length > 0 && (
                <ul>
                  {option.tradeoffs.map((tradeoff, index) => (
                    <li key={index}>{tradeoff}</li>
                  ))}
                </ul>
              )}
              <OptionExplanationButton
                context={buildClarificationOptionContext(project, question, option)}
                session={session}
                hostedDisclosureAccepted={hostedDisclosureAccepted}
              />
            </div>
          ))}
        </div>
      ) : null;
    const selectedOptionLabels = (question.response?.selectedOptionIds ?? [])
      .map((optionId) => question.options.find((option) => option.id === optionId)?.label)
      .filter((label): label is string => Boolean(label));

    return (
      <article className="clarification-card" key={question.id}>
        <div className="workspace-item-meta">
          <span className={'status-chip status-' + question.status}>
            {question.status.replace(/_/g, ' ')}
          </span>
          <span className="provenance-chip">Priority {questionPriorityScore(question)}/30</span>
          {question.recommendedOptionId && (
            <span className="provenance-chip">Recommendation available</span>
          )}
        </div>

        <div className="clarification-card-heading">
          <h3>{question.prompt}</h3>
          <span className="clarification-type">{question.responseType.replace(/_/g, ' ')}</span>
        </div>

        <p className="clarification-why">
          <strong>Why this matters</strong>
          {question.whyItMatters}
        </p>

        <p className="clarification-priority">
          Impact {question.priority.impact}/5 · Dependency {question.priority.dependency}/5 ·
          Uncertainty {question.priority.uncertainty}/5
        </p>

        {question.relatedRequirementIds.length > 0 && (
          <p className="clarification-related">
            Related requirements:{' '}
            {question.relatedRequirementIds
              .map((id) => project.requirements.find((requirement) => requirement.id === id)?.text)
              .filter((text): text is string => Boolean(text))
              .join(' · ')}
          </p>
        )}

        {isEditing ? (
          <div className="clarification-answer">
            {question.options.length > 0 && (
              <fieldset className="clarification-options">
                <legend>
                  {question.responseType === 'multiple_choice'
                    ? 'Choose all that apply'
                    : 'Choose one option'}
                </legend>
                {question.options.map((option) => {
                  const inputId = 'question-option-' + question.id + '-' + option.id;
                  const isRecommended = question.recommendedOptionId === option.id;
                  const isSelected = draft.selectedOptionIds.includes(option.id);

                  return (
                    <div className="clarification-option-row" key={option.id}>
                      <label
                        className={
                          isSelected
                            ? 'clarification-option clarification-option-selected'
                            : 'clarification-option'
                        }
                        htmlFor={inputId}
                      >
                        <input
                          checked={isSelected}
                          disabled={isBusy}
                          id={inputId}
                          name={'question-' + question.id}
                          onChange={(event) =>
                            toggleOption(question, option.id, event.currentTarget.checked)
                          }
                          type={question.responseType === 'multiple_choice' ? 'checkbox' : 'radio'}
                        />
                        <span className="clarification-option-copy">
                          <span className="clarification-option-title">
                            <strong>{option.label}</strong>
                            {isRecommended && (
                              <span className="recommended-label">Recommended</span>
                            )}
                          </span>
                          {option.description && <span>{option.description}</span>}
                          {option.tradeoffs.length > 0 && (
                            <span className="clarification-tradeoffs">
                              <strong>Trade-offs</strong>
                              <ul>
                                {option.tradeoffs.map((tradeoff, index) => (
                                  <li key={index}>{tradeoff}</li>
                                ))}
                              </ul>
                            </span>
                          )}
                        </span>
                      </label>
                      <OptionExplanationButton
                        context={buildClarificationOptionContext(project, question, option)}
                        session={session}
                        hostedDisclosureAccepted={hostedDisclosureAccepted}
                      />
                    </div>
                  );
                })}
              </fieldset>
            )}

            <div className="form-field">
              <label className="field-label" htmlFor={'question-answer-' + question.id}>
                {question.responseType === 'free_text'
                  ? 'Your answer'
                  : 'Additional context or custom answer'}
              </label>
              <textarea
                disabled={isBusy}
                id={'question-answer-' + question.id}
                maxLength={10_000}
                onChange={(event) => updateDraft(question, { text: event.target.value })}
                placeholder={
                  question.responseType === 'free_text'
                    ? 'Describe what you need…'
                    : 'Add context or describe an alternative…'
                }
                rows={3}
                value={draft.text}
              />
            </div>

            <div className="workspace-actions">
              <button
                className="button button-small button-primary"
                disabled={isBusy}
                onClick={() => void saveAnswer(question)}
                type="button"
                aria-label={'Save answer to question: ' + question.prompt}
              >
                Save answer
              </button>
              {question.recommendedOptionId && (
                <button
                  className="button button-small button-quiet"
                  disabled={isBusy}
                  onClick={() =>
                    void saveAnswer(question, [question.recommendedOptionId as string])
                  }
                  type="button"
                  aria-label={'Use recommendation for question: ' + question.prompt}
                >
                  Use recommendation
                </button>
              )}
              {editingQuestionId === question.id && (
                <button
                  className="button button-small button-quiet"
                  disabled={isBusy}
                  onClick={() => {
                    setEditingQuestionId(null);
                    clearDraft(question.id);
                    setErrorMessage(null);
                  }}
                  type="button"
                >
                  Cancel
                </button>
              )}
              {question.status === 'open' && (
                <button
                  className="button button-small button-quiet"
                  disabled={isBusy}
                  onClick={() =>
                    void persistQuestionChange(question, () =>
                      deferQuestion(project, question.id, commandContext()),
                    )
                  }
                  type="button"
                  aria-label={'Defer question: ' + question.prompt}
                >
                  Defer
                </button>
              )}
              {(question.status === 'open' || question.status === 'deferred') && (
                <button
                  className="button button-small button-quiet"
                  disabled={isBusy}
                  onClick={() =>
                    void persistQuestionChange(question, () =>
                      skipQuestion(project, question.id, commandContext()),
                    )
                  }
                  type="button"
                  aria-label={'Skip question: ' + question.prompt}
                >
                  Skip
                </button>
              )}
            </div>
          </div>
        ) : question.status === 'answered' ? (
          <div className="clarification-response">
            {renderReadOnlyOptions()}
            {selectedOptionLabels.length > 0 && (
              <p>
                <strong>Selected:</strong> {selectedOptionLabels.join(', ')}
              </p>
            )}
            {question.response?.text && (
              <p>
                <strong>Custom answer:</strong> {question.response.text}
              </p>
            )}
            <button
              className="button button-small button-quiet"
              disabled={isBusy}
              onClick={() => {
                setDrafts((current) => ({
                  ...current,
                  [question.id]: initialDraft(question),
                }));
                setEditingQuestionId(question.id);
                setErrorMessage(null);
              }}
              type="button"
            >
              Edit answer
            </button>
          </div>
        ) : (
          <>
            {renderReadOnlyOptions()}
            <p className="clarification-skipped-note">
              This question was skipped. It remains in the project history and was not treated as an
              answered decision.
            </p>
          </>
        )}
      </article>
    );
  }

  return (
    <section
      className="workspace-panel clarification-panel"
      id="workspace-clarifications"
      aria-labelledby="clarification-panel-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Review missing information</span>
          <h2 id="clarification-panel-title">Clarifications</h2>
        </div>
        <span className="project-count">{unresolvedCount} open</span>
      </div>

      <p className="workspace-copy">
        Questions are ordered by their impact, downstream dependency, and uncertainty. Answer only
        what matters now; skipping or deferring a question never blocks the rest of the workspace.
      </p>

      {errorMessage && (
        <p className="export-feedback export-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}

      {orderedQuestions.length === 0 ? (
        <div className="workspace-empty">
          <h3>No clarification questions yet</h3>
          <p>
            Use the optional Ollama gap-analysis action above to identify consequential unknowns.
            You can continue editing the brief or export it without answering any questions.
          </p>
        </div>
      ) : (
        <div className="clarification-list">{orderedQuestions.map(renderQuestion)}</div>
      )}
    </section>
  );
}
