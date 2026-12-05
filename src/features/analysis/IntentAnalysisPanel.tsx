import { useEffect, useRef, useState } from 'react';
import { addAiAnalysisProposals } from '../../domain/project/project.commands';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { ModelProviderError } from '../../application/ports/model-provider';
import { analyzeIntent, type IntentAnalysis } from '../../application/use-cases/analyze-intent';
import {
  isLoopbackOllamaEndpoint,
  normalizeOllamaEndpoint,
  OllamaModelProvider,
  type OllamaModelInfo,
} from '../../providers/ollama/ollama-provider';

const PREFERENCES_KEY = 'promptplanner.ollama.preferences.v1';
const DEFAULT_ENDPOINT = 'http://127.0.0.1:11434';

interface OllamaPreferences {
  endpoint: string;
  model: string;
}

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
    : 'The Ollama operation could not be completed. Please try again.';
}

function commandContext() {
  return { actor: 'ai' as const, now: new Date().toISOString() };
}

export function IntentAnalysisPanel({ project, isSaving, onSave }: IntentAnalysisPanelProps) {
  const [preferences, setPreferences] = useState<OllamaPreferences>(readPreferences);
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [connectedEndpoint, setConnectedEndpoint] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedModel, setSelectedModel] = useState(preferences.model);
  const [analysis, setAnalysis] = useState<IntentAnalysis | null>(null);
  const [analysisSaved, setAnalysisSaved] = useState(false);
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
  const isBusy = isConnecting || isAnalyzing || isSaving;
  const proposalCount = (analysis?.requirements.length ?? 0) + (analysis?.assumptions.length ?? 0);

  function updateEndpoint(value: string) {
    setPreferences((current) => ({ ...current, endpoint: value }));
    setModels([]);
    setConnectedEndpoint('');
    setSelectedModel('');
    setAnalysis(null);
    setAnalysisSaved(false);
    setErrorMessage(null);
    setNotice(null);
  }

  function updateModel(value: string) {
    setSelectedModel(value);
    setPreferences((current) => ({ ...current, model: value }));
    setAnalysis(null);
    setAnalysisSaved(false);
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
    setModels([]);
    setConnectedEndpoint('');

    try {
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
    if (!endpointIsConnected || !selectedModel) {
      setErrorMessage('Connect to Ollama and select an installed model first.');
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
      const provider = new OllamaModelProvider({ baseUrl: preferences.endpoint });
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
          <span className="section-kicker">Optional Ollama AI</span>
          <h2 id="ollama-analysis-title">Analyze with Ollama</h2>
        </div>
        <span className="revision-label">Ollama provider</span>
      </div>

      <p className="workspace-copy">
        Connect to an Ollama server (usually on the same machine), choose an installed model, and generate
        a structured interpretation of the original request.
      </p>

      <div className="ollama-settings-grid">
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
        <button
          className="button button-quiet ollama-connect-button"
          disabled={isBusy || !preferences.endpoint.trim()}
          onClick={() => void handleCheckConnection()}
          type="button"
        >
          {isConnecting ? 'Connecting…' : 'Check connection'}
        </button>
        <div className="form-field ollama-model-field">
          <label className="field-label" htmlFor="ollama-model">
            Installed model
          </label>
          <select
            id="ollama-model"
            disabled={!endpointIsConnected || models.length === 0 || isBusy}
            onChange={(event) => updateModel(event.target.value)}
            value={selectedModel}
          >
            <option value="">Select a model</option>
            {models.map((model) => (
              <option key={model.name} value={model.name}>
                {model.name}
              </option>
            ))}
          </select>
        </div>
        <button
          className="button button-primary ollama-analyze-button"
          disabled={!endpointIsConnected || !selectedModel || isBusy}
          onClick={() => void handleAnalyze()}
          type="button"
        >
          {isAnalyzing ? 'Analyzing…' : 'Analyze original request'}
        </button>
      </div>

      {(isConnecting || isAnalyzing) && (
        <button
          className="button button-small button-quiet ollama-cancel-button"
          onClick={() => requestController.current?.abort()}
          type="button"
        >
          Cancel request
        </button>
      )}

      <p className="workspace-hint ollama-privacy-note">
        Only the original request and its workflow/category metadata are sent when you run analysis.
        Project records are not uploaded as a whole. Do not point this at a public or untrusted
        Ollama server.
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
