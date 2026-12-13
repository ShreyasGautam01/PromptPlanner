import { useEffect, useRef, useState } from 'react';
import {
  addAiAnalysisProposals,
  addAiConsistencyFindings,
  addAiGapAnalysisQuestions,
} from '../../domain/project/project.commands';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { ModelProviderError, type ModelProvider } from '../../application/ports/model-provider';
import { analyzeIntent, type IntentAnalysis } from '../../application/use-cases/analyze-intent';
import { analyzeGaps, type GapAnalysisResult } from '../../application/use-cases/analyze-gaps';
import {
  checkConsistency,
  type ConsistencyAnalysisResult,
} from '../../application/use-cases/check-consistency';
import {
  isLoopbackOllamaEndpoint,
  normalizeOllamaEndpoint,
  OllamaModelProvider,
  type OllamaModelInfo,
} from '../../providers/ollama/ollama-provider';
import {
  OpenRouterModelProvider,
  type OpenRouterModelInfo,
} from '../../providers/openrouter/openrouter-provider';

const PREFERENCES_KEY = 'promptplanner.ollama.preferences.v1';
const DEFAULT_ENDPOINT = 'http://127.0.0.1:11434';

interface OllamaPreferences {
  endpoint: string;
  model: string;
}

type ProviderKind = 'ollama' | 'openrouter';

interface IntentAnalysisPanelProps {
  project: ProjectBrief;
  isSaving: boolean;
  onSave: (nextProject: ProjectBrief) => Promise<boolean>;
}

function readPreferences(): OllamaPreferences {
  try {
    const stored = window.localStorage.getItem(PREFERENCES_KEY);

    if (!stored) {
      return { endpoint: DEFAULT_ENDPOINT, model: '' };
    }

    const parsed: unknown = JSON.parse(stored);

    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'endpoint' in parsed &&
      typeof parsed.endpoint === 'string' &&
      'model' in parsed &&
      typeof parsed.model === 'string'
    ) {
      return {
        endpoint: normalizeOllamaEndpoint(parsed.endpoint),
        model: parsed.model.slice(0, 200),
      };
    }
  } catch {
    // Preferences are optional; a blocked or corrupt localStorage must not block the workflow.
  }

  return { endpoint: DEFAULT_ENDPOINT, model: '' };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ModelProviderError) {
    return error.message;
  }

  return error instanceof Error
    ? error.message
    : 'The AI provider operation could not be completed. Please try again.';
}

function commandContext() {
  return { actor: 'ai' as const, now: new Date().toISOString() };
}

export function IntentAnalysisPanel({ project, isSaving, onSave }: IntentAnalysisPanelProps) {
  const [providerKind, setProviderKind] = useState<ProviderKind>('ollama');
  const [openRouterApiKey, setOpenRouterApiKey] = useState('');
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModelInfo[]>([]);
  const [openRouterConnected, setOpenRouterConnected] = useState(false);
  const [hostedDisclosureAccepted, setHostedDisclosureAccepted] = useState(false);
  const [preferences, setPreferences] = useState<OllamaPreferences>(readPreferences);
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [connectedEndpoint, setConnectedEndpoint] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedModel, setSelectedModel] = useState(preferences.model);
  const [analysis, setAnalysis] = useState<IntentAnalysis | null>(null);
  const [analysisSaved, setAnalysisSaved] = useState(false);
  const [gapAnalysis, setGapAnalysis] = useState<GapAnalysisResult | null>(null);
  const [gapAnalysisSaved, setGapAnalysisSaved] = useState(false);
  const [isAnalyzingGaps, setIsAnalyzingGaps] = useState(false);
  const [consistencyAnalysis, setConsistencyAnalysis] = useState<ConsistencyAnalysisResult | null>(
    null,
  );
  const [consistencyAnalysisSaved, setConsistencyAnalysisSaved] = useState(false);
  const [isCheckingConsistency, setIsCheckingConsistency] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestController = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const endpoint = normalizeOllamaEndpoint(preferences.endpoint);
      window.localStorage.setItem(
        PREFERENCES_KEY,
        JSON.stringify({ endpoint, model: preferences.model }),
      );
    } catch {
      // Invalid endpoints (including URLs with embedded credentials) are never persisted.
    }
  }, [preferences]);

  useEffect(
    () => () => {
      requestController.current?.abort();
    },
    [],
  );

  const endpointIsConnected = (() => {
    try {
      return normalizeOllamaEndpoint(preferences.endpoint) === connectedEndpoint;
    } catch {
      return false;
    }
  })();
  const providerIsConnected =
    providerKind === 'ollama' ? endpointIsConnected : openRouterConnected;
  const isBusy =
    isConnecting || isAnalyzing || isAnalyzingGaps || isCheckingConsistency || isSaving;

  function createSelectedProvider(): ModelProvider {
    return providerKind === 'ollama'
      ? new OllamaModelProvider({ baseUrl: preferences.endpoint })
      : new OpenRouterModelProvider({ apiKey: openRouterApiKey });
  }
  const proposalCount = (analysis?.requirements.length ?? 0) + (analysis?.assumptions.length ?? 0);

  function updateEndpoint(value: string) {
    setPreferences((current) => ({ ...current, endpoint: value }));
    setModels([]);
    setConnectedEndpoint('');
    setSelectedModel('');
    setAnalysis(null);
    setAnalysisSaved(false);
    setGapAnalysis(null);
    setGapAnalysisSaved(false);
    setConsistencyAnalysis(null);
    setConsistencyAnalysisSaved(false);
    setErrorMessage(null);
    setNotice(null);
  }

  function updateProvider(value: ProviderKind) {
    setProviderKind(value);
    if (value !== 'openrouter') {
      setOpenRouterApiKey('');
    }
    setModels([]);
    setConnectedEndpoint('');
    setOpenRouterModels([]);
    setOpenRouterConnected(false);
    setSelectedModel(value === 'ollama' ? preferences.model : '');
    setHostedDisclosureAccepted(false);
    setAnalysis(null);
    setAnalysisSaved(false);
    setGapAnalysis(null);
    setGapAnalysisSaved(false);
    setConsistencyAnalysis(null);
    setConsistencyAnalysisSaved(false);
    setErrorMessage(null);
    setNotice(null);
  }

  function updateOpenRouterApiKey(value: string) {
    setOpenRouterApiKey(value);
    setOpenRouterModels([]);
    setOpenRouterConnected(false);
    setSelectedModel('');
    setHostedDisclosureAccepted(false);
    setAnalysis(null);
    setAnalysisSaved(false);
    setGapAnalysis(null);
    setGapAnalysisSaved(false);
    setConsistencyAnalysis(null);
    setConsistencyAnalysisSaved(false);
    setErrorMessage(null);
    setNotice(null);
  }

  function updateModel(value: string) {
    setSelectedModel(value);
    if (providerKind === 'ollama') {
      setPreferences((current) => ({ ...current, model: value }));
    } else {
      setHostedDisclosureAccepted(false);
    }
    setAnalysis(null);
    setAnalysisSaved(false);
    setGapAnalysis(null);
    setGapAnalysisSaved(false);
    setConsistencyAnalysis(null);
    setConsistencyAnalysisSaved(false);
    setErrorMessage(null);
    setNotice(null);
  }

  async function handleCheckConnection() {
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setIsConnecting(true);
    setErrorMessage(null);
    setNotice(null);

    try {
      if (providerKind === 'ollama') {
        setModels([]);
        setConnectedEndpoint('');
        const provider = new OllamaModelProvider({ baseUrl: preferences.endpoint });
        const availableModels = await provider.listModels({
          timeoutMs: 10_000,
          signal: controller.signal,
        });

        setModels(availableModels);
        setConnectedEndpoint(provider.baseUrl);

        const preferredModel = availableModels.find((item) => item.name === selectedModel);
        const nextModel = preferredModel?.name ?? availableModels[0]?.name ?? '';
        setSelectedModel(nextModel);
        setPreferences((current) => ({ ...current, model: nextModel }));
        setNotice(
          availableModels.length > 0
            ? `Connected to Ollama. Found ${availableModels.length} installed model(s).`
            : 'Connected to Ollama, but no local models are installed yet.',
        );
      } else {
        setOpenRouterModels([]);
        setOpenRouterConnected(false);
        const provider = new OpenRouterModelProvider({ apiKey: openRouterApiKey });
        const availableModels = await provider.listModels({
          timeoutMs: 15_000,
          signal: controller.signal,
        });

        setOpenRouterModels(availableModels);
        setOpenRouterConnected(true);
        const preferredModel = availableModels.find((item) => item.id === selectedModel);
        const nextModel = preferredModel?.id ?? availableModels[0]?.id ?? '';
        setSelectedModel(nextModel);
        setNotice(
          availableModels.length > 0
            ? `Connected to OpenRouter. Found ${availableModels.length} structured-output model(s) available to this API key.`
            : 'The API key is valid, but its model catalog contains no text models advertising structured-output support.',
        );
      }
    } catch (error) {
      if (!(error instanceof ModelProviderError && error.code === 'cancelled')) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
      }
      setIsConnecting(false);
    }
  }

  async function handleAnalyze() {
    if (!providerIsConnected || !selectedModel) {
      setErrorMessage('Connect to the selected provider and choose an available model first.');
      return;
    }

    if (providerKind === 'openrouter' && !hostedDisclosureAccepted) {
      setErrorMessage('Review and acknowledge the hosted-data disclosure before sending project content to OpenRouter.');
      return;
    }

    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setIsAnalyzing(true);
    setErrorMessage(null);
    setNotice(null);
    setAnalysis(null);
    setAnalysisSaved(false);

    try {
      const provider = createSelectedProvider();
      const result = await analyzeIntent({
        provider,
        project,
        model: selectedModel,
        signal: controller.signal,
      });

      setAnalysis(result);
      setNotice('Analysis is ready to review. Nothing has been added to the project yet.');
    } catch (error) {
      if (!(error instanceof ModelProviderError && error.code === 'cancelled')) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
      }
      setIsAnalyzing(false);
    }
  }

  async function handleAnalyzeGaps() {
    if (!providerIsConnected || !selectedModel) {
      setErrorMessage('Connect to the selected provider and choose an available model first.');
      return;
    }

    if (providerKind === 'openrouter' && !hostedDisclosureAccepted) {
      setErrorMessage('Review and acknowledge the hosted-data disclosure before sending project content to OpenRouter.');
      return;
    }

    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setIsAnalyzingGaps(true);
    setErrorMessage(null);
    setNotice(null);
    setGapAnalysis(null);
    setGapAnalysisSaved(false);

    try {
      const provider = createSelectedProvider();
      const result = await analyzeGaps({
        provider,
        project,
        model: selectedModel,
        signal: controller.signal,
      });

      setGapAnalysis(result);
      setNotice(
        result.questions.length > 0
          ? 'Gap analysis is ready to review. Nothing has been added to the project yet.'
          : 'No consequential unanswered gaps were identified in the supplied project context.',
      );
    } catch (error) {
      if (!(error instanceof ModelProviderError && error.code === 'cancelled')) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
      }
      setIsAnalyzingGaps(false);
    }
  }

  async function handleSaveGapQuestions() {
    if (!gapAnalysis || gapAnalysis.questions.length === 0 || gapAnalysisSaved) {
      return;
    }

    setErrorMessage(null);
    setNotice(null);

    try {
      const nextProject = addAiGapAnalysisQuestions(
        project,
        {
          questions: gapAnalysis.questions.map((question) => {
            const questionId = crypto.randomUUID();
            const options = question.options.map((option) => ({
              id: crypto.randomUUID(),
              label: option.label,
              ...(option.description ? { description: option.description } : {}),
              tradeoffs: option.tradeoffs,
            }));
            const recommendedOption =
              question.recommendedOptionIndex === undefined
                ? undefined
                : options[question.recommendedOptionIndex];

            return {
              id: questionId,
              prompt: question.prompt,
              whyItMatters: question.whyItMatters,
              responseType: question.responseType,
              priority: question.priority,
              options,
              ...(recommendedOption ? { recommendedOptionId: recommendedOption.id } : {}),
              relatedRequirementIds: question.relatedRequirementIds,
            };
          }),
        },
        commandContext(),
      );

      if (await onSave(nextProject)) {
        setGapAnalysisSaved(true);
        setNotice(
          'Saved ' +
            gapAnalysis.questions.length +
            ' open clarification question(s). Answer, skip, or defer them in the Clarifications section.',
        );
      } else {
        setErrorMessage(
          'The gap analysis is still available, but its questions were not saved. Retry after resolving the storage error.',
        );
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function handleCheckConsistency() {
    if (!providerIsConnected || !selectedModel) {
      setErrorMessage('Connect to the selected provider and choose an available model first.');
      return;
    }

    if (providerKind === 'openrouter' && !hostedDisclosureAccepted) {
      setErrorMessage('Review and acknowledge the hosted-data disclosure before sending project content to OpenRouter.');
      return;
    }

    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setIsCheckingConsistency(true);
    setErrorMessage(null);
    setNotice(null);
    setConsistencyAnalysis(null);
    setConsistencyAnalysisSaved(false);

    try {
      const provider = createSelectedProvider();
      const result = await checkConsistency({
        provider,
        project,
        model: selectedModel,
        signal: controller.signal,
      });
      setConsistencyAnalysis(result);
      setNotice(
        result.findings.length > 0
          ? 'Consistency analysis is ready to review. No finding has been saved yet.'
          : 'No explicit contradictions were identified in the supplied project context.',
      );
    } catch (error) {
      if (!(error instanceof ModelProviderError && error.code === 'cancelled')) {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
      }
      setIsCheckingConsistency(false);
    }
  }

  async function handleSaveConsistencyFindings() {
    if (
      !consistencyAnalysis ||
      consistencyAnalysis.findings.length === 0 ||
      consistencyAnalysisSaved
    ) {
      return;
    }

    setErrorMessage(null);
    setNotice(null);

    try {
      const nextProject = addAiConsistencyFindings(
        project,
        {
          findings: consistencyAnalysis.findings.map((finding) => ({
            id: crypto.randomUUID(),
            fingerprint: finding.fingerprint,
            category: finding.category,
            severity: finding.severity,
            title: finding.title,
            explanation: finding.explanation,
            suggestedResolution: finding.suggestedResolution,
            entityRefs: finding.entityRefs,
          })),
        },
        commandContext(),
      );

      if (await onSave(nextProject)) {
        setConsistencyAnalysisSaved(true);
        setNotice(
          'Saved ' +
            consistencyAnalysis.findings.length +
            ' open consistency finding(s). Review and resolve or defer them in the Consistency review section.',
        );
      } else {
        setErrorMessage(
          'The report is still available, but its findings were not saved. Retry after resolving the storage error.',
        );
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function handleSaveProposals() {
    if (!analysis || proposalCount === 0 || analysisSaved) {
      return;
    }

    setErrorMessage(null);
    setNotice(null);

    try {
      const nextProject = addAiAnalysisProposals(
        project,
        {
          requirements: analysis.requirements.map((item) => ({
            id: crypto.randomUUID(),
            text: item.text,
            ...(item.rationale ? { rationale: item.rationale } : {}),
          })),
          assumptions: analysis.assumptions.map((item) => ({
            id: crypto.randomUUID(),
            statement: item.statement,
            ...(item.rationale ? { rationale: item.rationale } : {}),
          })),
        },
        commandContext(),
      );

      if (await onSave(nextProject)) {
        setAnalysisSaved(true);
        setNotice(
          `Saved ${analysis.requirements.length} proposed requirement(s) and ${analysis.assumptions.length} unconfirmed assumption(s). None was accepted automatically.`,
        );
      } else {
        setErrorMessage(
          'The analysis is still available, but the proposals were not saved. Retry saving them after resolving the storage error.',
        );
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  return (
    <section
      className="workspace-panel ollama-analysis-panel"
      aria-labelledby="ollama-analysis-title"
    >
      <div className="workspace-panel-heading">
        <div>
          <span className="section-kicker">Optional model provider</span>
          <h2 id="ollama-analysis-title">
            {providerKind === 'ollama' ? 'Analyze with Ollama' : 'Analyze with OpenRouter'}
          </h2>
        </div>
        <span className="revision-label">
          {providerKind === 'ollama' ? 'Local provider' : 'Hosted provider'}
        </span>
      </div>

      <p className="workspace-copy">
        Choose a local or hosted provider, discover compatible models, and generate a structured
        interpretation. Manual editing, local persistence, and exports remain available without either provider.
      </p>

      <div className="form-field provider-selector-field">
        <label className="field-label" htmlFor="model-provider">
          Model provider
        </label>
        <select
          id="model-provider"
          disabled={isBusy}
          onChange={(event) => updateProvider(event.target.value as ProviderKind)}
          value={providerKind}
        >
          <option value="ollama">Ollama · local</option>
          <option value="openrouter">OpenRouter · hosted</option>
        </select>
      </div>

      <div className="ollama-settings-grid">
        {providerKind === 'ollama' ? (
          <div className="form-field ollama-endpoint-field">
            <label className="field-label" htmlFor="ollama-endpoint">
              Ollama endpoint
            </label>
            <input
              className="ollama-text-input"
              id="ollama-endpoint"
              maxLength={2_048}
              disabled={isBusy}
              onChange={(event) => updateEndpoint(event.target.value)}
              placeholder={DEFAULT_ENDPOINT}
              value={preferences.endpoint}
            />
          </div>
        ) : (
          <div className="form-field ollama-endpoint-field">
            <label className="field-label" htmlFor="openrouter-api-key">
              OpenRouter API key
            </label>
            <input
              className="ollama-text-input"
              id="openrouter-api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              maxLength={73}
              disabled={isBusy}
              onChange={(event) => updateOpenRouterApiKey(event.target.value)}
              placeholder="sk-or-v1-…"
              value={openRouterApiKey}
            />
            <span className="workspace-hint">
              Held in this page's memory only. It is not saved to localStorage, IndexedDB, project exports, or source files.
            </span>
          </div>
        )}
        <button
          className="button button-quiet ollama-connect-button"
          disabled={
            isBusy ||
            (providerKind === 'ollama'
              ? !preferences.endpoint.trim()
              : !openRouterApiKey.trim())
          }
          onClick={() => void handleCheckConnection()}
          type="button"
        >
          {isConnecting ? 'Connecting…' : 'Check connection'}
        </button>
        {providerKind === 'openrouter' && (
          <button
            className="button button-small button-quiet"
            disabled={isBusy || !openRouterApiKey}
            onClick={() => updateOpenRouterApiKey('')}
            type="button"
          >
            Clear API key
          </button>
        )}
        <div className="form-field ollama-model-field">
          <label className="field-label" htmlFor="ollama-model">
            Available structured-output model
          </label>
          <select
            id="ollama-model"
            disabled={
              !providerIsConnected ||
              isBusy ||
              (providerKind === 'ollama'
                ? models.length === 0
                : openRouterModels.length === 0)
            }
            onChange={(event) => updateModel(event.target.value)}
            value={selectedModel}
          >
            <option value="">Select a model</option>
            {providerKind === 'ollama'
              ? models.map((model) => (
                  <option key={model.name} value={model.name}>
                    {model.name}
                  </option>
                ))
              : openRouterModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name} · {model.id}
                  </option>
                ))}
          </select>
          {providerKind === 'openrouter' && selectedModel && (
            <span className="workspace-hint">
              {(() => {
                const model = openRouterModels.find((item) => item.id === selectedModel);
                if (!model) return '';
                const price = (value: number | undefined) =>
                  value === undefined
                    ? 'not listed'
                    : '$' + (value * 1_000_000).toFixed(3) + '/1M tokens';
                return (
                  'Context ' +
                  (model.contextLength?.toLocaleString() ?? 'not listed') +
                  ' tokens · Input ' +
                  price(model.promptPrice) +
                  ' · Output ' +
                  price(model.completionPrice)
                );
              })()}
            </span>
          )}
        </div>
        <button
          className="button button-primary ollama-analyze-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleAnalyze()}
          type="button"
        >
          {isAnalyzing ? 'Analyzing…' : 'Analyze original request'}
        </button>
        <button
          className="button button-quiet ollama-gap-analysis-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleAnalyzeGaps()}
          type="button"
        >
          {isAnalyzingGaps ? 'Finding gaps…' : 'Find clarification gaps'}
        </button>
        <button
          className="button button-quiet ollama-consistency-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleCheckConsistency()}
          type="button"
        >
          {isCheckingConsistency ? 'Checking consistency…' : 'Check consistency'}
        </button>
      </div>

      {(isConnecting || isAnalyzing || isAnalyzingGaps || isCheckingConsistency) && (
        <button
          className="button button-small button-quiet ollama-cancel-button"
          onClick={() => requestController.current?.abort()}
          type="button"
        >
          Cancel request
        </button>
      )}

      {providerKind === 'openrouter' ? (
        <div className="openrouter-disclosure">
          <p className="workspace-hint">
            OpenRouter is a hosted service. Running intent analysis sends the original request and
            workflow/category metadata. Gap and consistency analysis send their scoped project
            context. OpenRouter routes requests to upstream model providers; their logging,
            retention, and training practices can differ. Review the
            {' '}<a href="https://openrouter.ai/privacy" target="_blank" rel="noreferrer">OpenRouter privacy policy</a>
            {' '}and the selected provider's data policy before sending content.
          </p>
          <label className="openrouter-consent" htmlFor="openrouter-hosted-consent">
            <input
              id="openrouter-hosted-consent"
              type="checkbox"
              checked={hostedDisclosureAccepted}
              disabled={!openRouterConnected || !selectedModel || isBusy}
              onChange={(event) => setHostedDisclosureAccepted(event.target.checked)}
            />
            <span>
              I understand that this operation sends project content from this browser to OpenRouter
              and its selected upstream model provider.
            </span>
          </label>
          <p className="workspace-hint">
            The API key remains in page memory only, but browser-side code cannot provide server-side
            secret isolation. Use a key with a spending limit, and clear it when finished. A cancelled
            non-streaming request may still complete upstream and incur charges.
          </p>
        </div>
      ) : (
        <p className="workspace-hint ollama-privacy-note">
          Intent analysis sends the original request and workflow/category metadata. Gap and
          consistency analysis send scoped brief context containing relevant sections, requirements,
          decisions, assumptions, and question summaries; persistence/export metadata and external
          references are excluded. Model findings are previews until explicitly saved. Do not point
          this at a public or untrusted Ollama server.
        </p>
      )}

      {providerKind === 'ollama' &&
        !isLoopbackOllamaEndpoint(preferences.endpoint) &&
        preferences.endpoint.trim() !== '' && (
        <p className="ollama-remote-warning" role="note">
          This is not a loopback address. Analysis content will be sent to the configured remote
          endpoint; use it only when you trust and control that destination.
        </p>
      )}

      {errorMessage && (
        <p className="export-feedback export-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}
      {notice && (
        <p className="export-feedback" role="status">
          {notice}
        </p>
      )}

      {consistencyAnalysis && (
        <div className="intent-analysis-preview consistency-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Consistency report preview</span>
              <h3>Review possible contradictions</h3>
            </div>
            <span className="project-count">{consistencyAnalysis.findings.length} findings</span>
          </div>

          <p className="workspace-hint">
            {consistencyAnalysis.duplicatesRemoved} duplicate finding(s) removed. These are
            suggestions, not confirmed errors. Nothing is changed or saved until you confirm.
          </p>

          {consistencyAnalysis.findings.length === 0 ? (
            <div className="workspace-empty">
              <h3>No explicit contradictions identified</h3>
              <p>The checker did not find incompatible active requirements or decisions.</p>
            </div>
          ) : (
            <div className="consistency-finding-list">
              {consistencyAnalysis.findings.map((finding) => (
                <article className="consistency-finding-card" key={finding.fingerprint}>
                  <div className="workspace-item-meta">
                    <span
                      className={'consistency-severity consistency-severity-' + finding.severity}
                    >
                      {finding.severity} severity
                    </span>
                    <span className="provenance-chip">{finding.category.replace(/_/g, ' ')}</span>
                  </div>
                  <h3>{finding.title}</h3>
                  <p className="consistency-explanation">{finding.explanation}</p>
                  <div className="consistency-suggestion">
                    <strong>Suggested next step — not applied</strong>
                    <p>{finding.suggestedResolution}</p>
                  </div>
                  <div className="consistency-linked-items">
                    <span className="field-label">Linked project items</span>
                    <ul>
                      {finding.entityRefs.map((reference) => {
                        const label =
                          reference.kind === 'requirement'
                            ? project.requirements.find((item) => item.id === reference.id)?.text
                            : project.decisions.find((item) => item.id === reference.id)?.question;
                        return (
                          <li key={reference.kind + ':' + reference.id}>
                            {reference.kind}: {label ?? 'Unknown item'}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={
              isSaving ||
              isBusy ||
              consistencyAnalysisSaved ||
              consistencyAnalysis.findings.length === 0
            }
            onClick={() => void handleSaveConsistencyFindings()}
            type="button"
          >
            {consistencyAnalysisSaved ? 'Consistency findings saved' : 'Save findings for review'}
          </button>
          {consistencyAnalysisSaved && (
            <p className="workspace-hint">
              The findings are now open project items. Resolve or defer each one explicitly in the
              Consistency review section; neither side of a contradiction was changed automatically.
            </p>
          )}
        </div>
      )}

      {gapAnalysis && (
        <div className="intent-analysis-preview gap-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Prioritized gap analysis</span>
              <h3>Review clarification questions</h3>
            </div>
            <span className="project-count">{gapAnalysis.questions.length} questions</span>
          </div>

          <p className="workspace-hint">
            {gapAnalysis.duplicatesRemoved} duplicate candidate(s) removed. The priority score is
            calculated in the application from impact, dependency, and uncertainty; the model does
            not choose its own ranking score.
          </p>

          {gapAnalysis.questions.length === 0 ? (
            <div className="workspace-empty">
              <h3>No consequential gaps identified</h3>
              <p>You can continue manually or export the current brief without adding questions.</p>
            </div>
          ) : (
            <div className="clarification-list">
              {gapAnalysis.questions.map((question, index) => (
                <article className="clarification-card" key={index}>
                  <div className="workspace-item-meta">
                    <span className="status-chip status-open">
                      Priority {question.priorityScore}/30
                    </span>
                    <span className="provenance-chip">
                      Impact {question.priority.impact}/5 · Dependency{' '}
                      {question.priority.dependency}/5 · Uncertainty {question.priority.uncertainty}
                      /5
                    </span>
                  </div>
                  <div className="clarification-card-heading">
                    <h3>{question.prompt}</h3>
                    <span className="clarification-type">
                      {question.responseType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="clarification-why">
                    <strong>Why this matters</strong>
                    {question.whyItMatters}
                  </p>
                  {question.options.length > 0 && (
                    <div className="clarification-options">
                      {question.options.map((option, optionIndex) => (
                        <div className="clarification-option" key={optionIndex}>
                          <span className="clarification-option-copy">
                            <span className="clarification-option-title">
                              <strong>{option.label}</strong>
                              {question.recommendedOptionIndex === optionIndex && (
                                <span className="recommended-label">Recommended</span>
                              )}
                            </span>
                            {option.description && <span>{option.description}</span>}
                            {option.tradeoffs.length > 0 && (
                              <span className="clarification-tradeoffs">
                                <strong>Trade-offs</strong>
                                <ul>
                                  {option.tradeoffs.map((tradeoff, tradeoffIndex) => (
                                    <li key={tradeoffIndex}>{tradeoff}</li>
                                  ))}
                                </ul>
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={isSaving || isBusy || gapAnalysisSaved || gapAnalysis.questions.length === 0}
            onClick={() => void handleSaveGapQuestions()}
            type="button"
          >
            {gapAnalysisSaved ? 'Clarification questions saved' : 'Save clarification questions'}
          </button>
          {gapAnalysisSaved && (
            <p className="workspace-hint">
              Questions are now open items. The model has not answered, skipped, or deferred them.
            </p>
          )}
        </div>
      )}

      {analysis && (
        <div className="intent-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Model interpretation</span>
              <h3>Review before adding to the brief</h3>
            </div>
            <span className="project-count">{proposalCount} proposals</span>
          </div>

          <div className="intent-analysis-summary">
            <span className="field-label">Summary</span>
            <p>{analysis.summary}</p>
            <span className="field-label">Objective</span>
            <p>{analysis.objective}</p>
          </div>

          {analysis.targetUsers.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Potential target users</h4>
              <ul>
                {analysis.targetUsers.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis.desiredOutcomes.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Desired outcomes</h4>
              <ul>
                {analysis.desiredOutcomes.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis.requirements.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Proposed requirements</h4>
              {analysis.requirements.map((item, index) => (
                <article className="intent-analysis-item" key={index}>
                  <p>{item.text}</p>
                  {item.rationale && <span>{item.rationale}</span>}
                </article>
              ))}
            </div>
          )}

          {analysis.assumptions.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Unconfirmed assumptions</h4>
              {analysis.assumptions.map((item, index) => (
                <article className="intent-analysis-item" key={index}>
                  <p>{item.statement}</p>
                  {item.rationale && <span>{item.rationale}</span>}
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={isSaving || isBusy || analysisSaved || proposalCount === 0}
            onClick={() => void handleSaveProposals()}
            type="button"
          >
            {analysisSaved ? 'Proposals saved' : 'Save proposals for review'}
          </button>
          {analysisSaved && (
            <p className="workspace-hint">
              Review the new AI-proposed requirements and unconfirmed assumptions in the sections
              below. They remain unresolved until you make a decision.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
 + (value * 1_000_000).toFixed(3) + '/1M tokens';
                return (
                  'Context ' +
                  (model.contextLength?.toLocaleString() ?? 'not listed') +
                  ' tokens · Input ' +
                  price(model.promptPrice) +
                  ' · Output ' +
                  price(model.completionPrice)
                );
              })()}
            </span>
          )}
        </div>
        <button
          className="button button-primary ollama-analyze-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleAnalyze()}
          type="button"
        >
          {isAnalyzing ? 'Analyzing…' : 'Analyze original request'}
        </button>
        <button
          className="button button-quiet ollama-gap-analysis-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleAnalyzeGaps()}
          type="button"
        >
          {isAnalyzingGaps ? 'Finding gaps…' : 'Find clarification gaps'}
        </button>
        <button
          className="button button-quiet ollama-consistency-button"
          disabled={!providerIsConnected || !selectedModel || isBusy}
          onClick={() => void handleCheckConsistency()}
          type="button"
        >
          {isCheckingConsistency ? 'Checking consistency…' : 'Check consistency'}
        </button>
      </div>

      {(isConnecting || isAnalyzing || isAnalyzingGaps || isCheckingConsistency) && (
        <button
          className="button button-small button-quiet ollama-cancel-button"
          onClick={() => requestController.current?.abort()}
          type="button"
        >
          Cancel request
        </button>
      )}

      <p className="workspace-hint ollama-privacy-note">
        Intent analysis sends the original request and workflow/category metadata. Gap and
        consistency analysis send scoped brief context containing relevant sections, requirements,
        decisions, assumptions, and question summaries; persistence/export metadata and external
        references are excluded. Model findings are previews until explicitly saved. Do not point
        this at a public or untrusted Ollama server.
      </p>

      {!isLoopbackOllamaEndpoint(preferences.endpoint) && preferences.endpoint.trim() !== '' && (
        <p className="ollama-remote-warning" role="note">
          This is not a loopback address. Analysis content will be sent to the configured remote
          endpoint; use it only when you trust and control that destination.
        </p>
      )}

      {errorMessage && (
        <p className="export-feedback export-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}
      {notice && (
        <p className="export-feedback" role="status">
          {notice}
        </p>
      )}

      {consistencyAnalysis && (
        <div className="intent-analysis-preview consistency-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Consistency report preview</span>
              <h3>Review possible contradictions</h3>
            </div>
            <span className="project-count">{consistencyAnalysis.findings.length} findings</span>
          </div>

          <p className="workspace-hint">
            {consistencyAnalysis.duplicatesRemoved} duplicate finding(s) removed. These are
            suggestions, not confirmed errors. Nothing is changed or saved until you confirm.
          </p>

          {consistencyAnalysis.findings.length === 0 ? (
            <div className="workspace-empty">
              <h3>No explicit contradictions identified</h3>
              <p>The checker did not find incompatible active requirements or decisions.</p>
            </div>
          ) : (
            <div className="consistency-finding-list">
              {consistencyAnalysis.findings.map((finding) => (
                <article className="consistency-finding-card" key={finding.fingerprint}>
                  <div className="workspace-item-meta">
                    <span
                      className={'consistency-severity consistency-severity-' + finding.severity}
                    >
                      {finding.severity} severity
                    </span>
                    <span className="provenance-chip">{finding.category.replace(/_/g, ' ')}</span>
                  </div>
                  <h3>{finding.title}</h3>
                  <p className="consistency-explanation">{finding.explanation}</p>
                  <div className="consistency-suggestion">
                    <strong>Suggested next step — not applied</strong>
                    <p>{finding.suggestedResolution}</p>
                  </div>
                  <div className="consistency-linked-items">
                    <span className="field-label">Linked project items</span>
                    <ul>
                      {finding.entityRefs.map((reference) => {
                        const label =
                          reference.kind === 'requirement'
                            ? project.requirements.find((item) => item.id === reference.id)?.text
                            : project.decisions.find((item) => item.id === reference.id)?.question;
                        return (
                          <li key={reference.kind + ':' + reference.id}>
                            {reference.kind}: {label ?? 'Unknown item'}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={
              isSaving ||
              isBusy ||
              consistencyAnalysisSaved ||
              consistencyAnalysis.findings.length === 0
            }
            onClick={() => void handleSaveConsistencyFindings()}
            type="button"
          >
            {consistencyAnalysisSaved ? 'Consistency findings saved' : 'Save findings for review'}
          </button>
          {consistencyAnalysisSaved && (
            <p className="workspace-hint">
              The findings are now open project items. Resolve or defer each one explicitly in the
              Consistency review section; neither side of a contradiction was changed automatically.
            </p>
          )}
        </div>
      )}

      {gapAnalysis && (
        <div className="intent-analysis-preview gap-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Prioritized gap analysis</span>
              <h3>Review clarification questions</h3>
            </div>
            <span className="project-count">{gapAnalysis.questions.length} questions</span>
          </div>

          <p className="workspace-hint">
            {gapAnalysis.duplicatesRemoved} duplicate candidate(s) removed. The priority score is
            calculated in the application from impact, dependency, and uncertainty; the model does
            not choose its own ranking score.
          </p>

          {gapAnalysis.questions.length === 0 ? (
            <div className="workspace-empty">
              <h3>No consequential gaps identified</h3>
              <p>You can continue manually or export the current brief without adding questions.</p>
            </div>
          ) : (
            <div className="clarification-list">
              {gapAnalysis.questions.map((question, index) => (
                <article className="clarification-card" key={index}>
                  <div className="workspace-item-meta">
                    <span className="status-chip status-open">
                      Priority {question.priorityScore}/30
                    </span>
                    <span className="provenance-chip">
                      Impact {question.priority.impact}/5 · Dependency{' '}
                      {question.priority.dependency}/5 · Uncertainty {question.priority.uncertainty}
                      /5
                    </span>
                  </div>
                  <div className="clarification-card-heading">
                    <h3>{question.prompt}</h3>
                    <span className="clarification-type">
                      {question.responseType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="clarification-why">
                    <strong>Why this matters</strong>
                    {question.whyItMatters}
                  </p>
                  {question.options.length > 0 && (
                    <div className="clarification-options">
                      {question.options.map((option, optionIndex) => (
                        <div className="clarification-option" key={optionIndex}>
                          <span className="clarification-option-copy">
                            <span className="clarification-option-title">
                              <strong>{option.label}</strong>
                              {question.recommendedOptionIndex === optionIndex && (
                                <span className="recommended-label">Recommended</span>
                              )}
                            </span>
                            {option.description && <span>{option.description}</span>}
                            {option.tradeoffs.length > 0 && (
                              <span className="clarification-tradeoffs">
                                <strong>Trade-offs</strong>
                                <ul>
                                  {option.tradeoffs.map((tradeoff, tradeoffIndex) => (
                                    <li key={tradeoffIndex}>{tradeoff}</li>
                                  ))}
                                </ul>
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={isSaving || isBusy || gapAnalysisSaved || gapAnalysis.questions.length === 0}
            onClick={() => void handleSaveGapQuestions()}
            type="button"
          >
            {gapAnalysisSaved ? 'Clarification questions saved' : 'Save clarification questions'}
          </button>
          {gapAnalysisSaved && (
            <p className="workspace-hint">
              Questions are now open items. The model has not answered, skipped, or deferred them.
            </p>
          )}
        </div>
      )}

      {analysis && (
        <div className="intent-analysis-preview">
          <div className="workspace-panel-heading">
            <div>
              <span className="section-kicker">Model interpretation</span>
              <h3>Review before adding to the brief</h3>
            </div>
            <span className="project-count">{proposalCount} proposals</span>
          </div>

          <div className="intent-analysis-summary">
            <span className="field-label">Summary</span>
            <p>{analysis.summary}</p>
            <span className="field-label">Objective</span>
            <p>{analysis.objective}</p>
          </div>

          {analysis.targetUsers.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Potential target users</h4>
              <ul>
                {analysis.targetUsers.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis.desiredOutcomes.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Desired outcomes</h4>
              <ul>
                {analysis.desiredOutcomes.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {analysis.requirements.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Proposed requirements</h4>
              {analysis.requirements.map((item, index) => (
                <article className="intent-analysis-item" key={index}>
                  <p>{item.text}</p>
                  {item.rationale && <span>{item.rationale}</span>}
                </article>
              ))}
            </div>
          )}

          {analysis.assumptions.length > 0 && (
            <div className="intent-analysis-list">
              <h4>Unconfirmed assumptions</h4>
              {analysis.assumptions.map((item, index) => (
                <article className="intent-analysis-item" key={index}>
                  <p>{item.statement}</p>
                  {item.rationale && <span>{item.rationale}</span>}
                </article>
              ))}
            </div>
          )}

          <button
            className="button button-primary"
            disabled={isSaving || isBusy || analysisSaved || proposalCount === 0}
            onClick={() => void handleSaveProposals()}
            type="button"
          >
            {analysisSaved ? 'Proposals saved' : 'Save proposals for review'}
          </button>
          {analysisSaved && (
            <p className="workspace-hint">
              Review the new AI-proposed requirements and unconfirmed assumptions in the sections
              below. They remain unresolved until you make a decision.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
