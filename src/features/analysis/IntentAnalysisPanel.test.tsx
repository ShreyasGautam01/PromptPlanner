import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addUserRequirement } from '../../domain/project/project.commands';
import { createProject } from '../../domain/project/project.lifecycle';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { IntentAnalysisPanel } from './IntentAnalysisPanel';

const timestamp = '2026-12-05T12:00:00.000Z';

function makeProject(): ProjectBrief {
  return createProject(
    {
      id: 'ollama-panel-project',
      originalRequest: 'Build a small local-first study planner.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );
}

const intentAnalysis = {
  summary: 'A local-first tool for organizing personal study plans.',
  objective: 'Help one person plan study sessions and track progress.',
  targetUsers: ['A person organizing their own study schedule.'],
  desiredOutcomes: ['A clear weekly plan.'],
  requirements: [
    {
      text: 'Users can create and edit study plans.',
      rationale: 'Plan creation and maintenance are central to the request.',
    },
  ],
  assumptions: [
    {
      statement: 'The first version is intended for one person.',
      rationale: 'The request does not mention collaboration.',
    },
  ],
};

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('IntentAnalysisPanel', () => {
  it('connects, selects a model, previews analysis, and saves unresolved proposals', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '0.5.1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(input).endsWith('/api/tags')) {
        return new Response(
          JSON.stringify({ models: [{ name: 'qwen2.5:3b', model: 'qwen2.5:3b' }] }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response(
        JSON.stringify({
          model: 'qwen2.5:3b',
          message: { role: 'assistant', content: JSON.stringify(intentAnalysis) },
          done: true,
          done_reason: 'stop',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('crypto', {
      randomUUID: vi
        .fn()
        .mockReturnValueOnce('generated-requirement')
        .mockReturnValueOnce('generated-assumption'),
    });
    const project = makeProject();
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      void nextProject;
      return true;
    });

    render(<IntentAnalysisPanel project={project} isSaving={false} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    expect(await screen.findByText(/connected to ollama/i)).toBeInTheDocument();

    expect(screen.getByLabelText('Installed model')).toHaveValue('qwen2.5:3b');
    fireEvent.click(screen.getByRole('button', { name: 'Analyze original request' }));

    expect(await screen.findByText('Review before adding to the brief')).toBeInTheDocument();
    expect(screen.getByText(intentAnalysis.summary)).toBeInTheDocument();
    expect(screen.getByText(intentAnalysis.requirements[0].text)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save proposals for review' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0]?.[0];
    expect(saved?.requirements).toEqual([
      expect.objectContaining({
        id: 'generated-requirement',
        provenance: 'ai_proposed',
        status: 'proposed',
      }),
    ]);
    expect(saved?.assumptions).toEqual([
      expect.objectContaining({
        id: 'generated-assumption',
        provenance: 'ai_proposed',
        status: 'unconfirmed',
      }),
    ]);
    expect(await screen.findByRole('button', { name: 'Proposals saved' })).toBeDisabled();
  });

  it('does not save project changes when the model returns an invalid structured response', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '0.5.1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(input).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'test-model' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          model: 'test-model',
          message: { role: 'assistant', content: JSON.stringify({ summary: 'Incomplete' }) },
          done: true,
          done_reason: 'stop',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const onSave = vi.fn(async () => true);

    render(<IntentAnalysisPanel project={makeProject()} isSaving={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    await screen.findByText(/connected to ollama/i);
    fireEvent.click(screen.getByRole('button', { name: 'Analyze original request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /did not match the intent-analysis schema/i,
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not persist credentials embedded in an endpoint URL', () => {
    render(
      <IntentAnalysisPanel project={makeProject()} isSaving={false} onSave={async () => true} />,
    );
    fireEvent.change(screen.getByLabelText('Ollama endpoint'), {
      target: { value: 'http://user:secret@127.0.0.1:11434' },
    });

    const storedPreferences =
      window.localStorage.getItem('promptplanner.ollama.preferences.v1') ?? '';
    expect(storedPreferences).not.toContain('user');
    expect(storedPreferences).not.toContain('secret');
  });

  it('shows the remote endpoint warning when a non-loopback host is configured', () => {
    render(
      <IntentAnalysisPanel project={makeProject()} isSaving={false} onSave={async () => true} />,
    );
    fireEvent.change(screen.getByLabelText('Ollama endpoint'), {
      target: { value: 'http://192.168.1.50:11434' },
    });

    expect(screen.getByRole('note')).toHaveTextContent(/not a loopback address/i);
  });

  it('previews prioritized gap questions and saves them as open clarifications only after confirmation', async () => {
    const gapResponse = {
      questions: [
        {
          prompt: 'Where should study data be stored?',
          whyItMatters: 'Storage determines privacy, portability, and synchronization behavior.',
          responseType: 'single_choice',
          priority: { impact: 5, uncertainty: 4, dependency: 3 },
          options: [
            {
              label: 'Only in this browser',
              description: 'Keep records in local browser storage.',
              tradeoffs: ['No automatic synchronization across devices.'],
            },
            {
              label: 'Hosted synchronization',
              description: 'Use a remote service to synchronize records.',
              tradeoffs: ['Requires a trusted service and network access.'],
            },
          ],
          recommendedOptionIndex: 0,
          relatedRequirementIds: [],
        },
      ],
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '0.5.1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(input).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:3b' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          model: 'qwen2.5:3b',
          message: { role: 'assistant', content: JSON.stringify(gapResponse) },
          done: true,
          done_reason: 'stop',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('crypto', {
      randomUUID: vi
        .fn()
        .mockReturnValueOnce('generated-question')
        .mockReturnValueOnce('generated-option-local')
        .mockReturnValueOnce('generated-option-hosted'),
    });
    const project = makeProject();
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<IntentAnalysisPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    await screen.findByText(/connected to ollama/i);

    fireEvent.click(screen.getByRole('button', { name: 'Find clarification gaps' }));
    expect(
      await screen.findByText(
        'Storage determines privacy, portability, and synchronization behavior.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('No automatic synchronization across devices.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save clarification questions' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.questions).toEqual([
      expect.objectContaining({
        id: 'generated-question',
        prompt: 'Where should study data be stored?',
        status: 'open',
        recommendedOptionId: 'generated-option-local',
        options: expect.arrayContaining([
          expect.objectContaining({
            id: 'generated-option-hosted',
            label: 'Hosted synchronization',
          }),
        ]),
      }),
    ]);
  });

  it('previews consistency findings and persists them as open only after confirmation', async () => {
    const base = makeProject();
    const project = addUserRequirement(
      addUserRequirement(
        base,
        { id: 'consistency-local', text: 'Study data must remain on this device.' },
        { actor: 'user', now: '2026-12-05T12:01:00.000Z' },
      ),
      { id: 'consistency-cloud', text: 'Study data must synchronize to cloud storage.' },
      { actor: 'user', now: '2026-12-05T12:02:00.000Z' },
    );
    const report = {
      findings: [
        {
          category: 'requirement_conflict',
          severity: 'high',
          title: 'Local-only storage conflicts with cloud synchronization',
          explanation:
            'One accepted requirement restricts data to this device while another requires cloud synchronization.',
          suggestedResolution:
            'Clarify whether the first release must stay local-only or may synchronize.',
          entityRefs: [
            { kind: 'requirement', id: 'consistency-local' },
            { kind: 'requirement', id: 'consistency-cloud' },
          ],
        },
      ],
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '0.5.1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(input).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:3b' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          model: 'qwen2.5:3b',
          message: { role: 'assistant', content: JSON.stringify(report) },
          done: true,
          done_reason: 'stop',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('crypto', {
      randomUUID: vi.fn().mockReturnValueOnce('generated-consistency-finding'),
    });
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<IntentAnalysisPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    await screen.findByText(/connected to ollama/i);

    fireEvent.click(screen.getByRole('button', { name: 'Check consistency' }));
    expect(
      await screen.findByText(
        'One accepted requirement restricts data to this device while another requires cloud synchronization.',
      ),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save findings for review' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.consistencyFindings).toEqual([
      expect.objectContaining({
        id: 'generated-consistency-finding',
        category: 'requirement_conflict',
        status: 'open',
        entityRefs: [
          { kind: 'requirement', id: 'consistency-local' },
          { kind: 'requirement', id: 'consistency-cloud' },
        ],
      }),
    ]);
  });
  it('clears the hosted API key when switching back to the local provider', () => {
    render(
      <IntentAnalysisPanel project={makeProject()} isSaving={false} onSave={async () => true} />,
    );
    fireEvent.change(screen.getByLabelText('Model provider'), {
      target: { value: 'openrouter' },
    });
    fireEvent.change(screen.getByLabelText('OpenRouter API key'), {
      target: { value: 'sk-or-v1-' + 'c'.repeat(64) },
    });
    expect(screen.getByLabelText('OpenRouter API key')).toHaveValue('sk-or-v1-' + 'c'.repeat(64));

    fireEvent.change(screen.getByLabelText('Model provider'), {
      target: { value: 'ollama' },
    });
    expect(screen.queryByLabelText('OpenRouter API key')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Model provider'), {
      target: { value: 'openrouter' },
    });
    expect(screen.getByLabelText('OpenRouter API key')).toHaveValue('');
  });

  it('uses OpenRouter only after hosted-data acknowledgement and keeps the API key out of storage', async () => {
    const apiKey = 'sk-or-v1-' + 'b'.repeat(64);
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/models/user')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'test/structured-model',
                name: 'Test Structured Model',
                context_length: 64000,
                supported_parameters: ['structured_outputs', 'response_format'],
                architecture: { output_modalities: ['text'] },
                pricing: { prompt: '0.000001', completion: '0.000002' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.endsWith('/api/v1/chat/completions')) {
        return new Response(
          JSON.stringify({
            model: 'test/structured-model',
            choices: [
              {
                finish_reason: 'stop',
                message: { role: 'assistant', content: JSON.stringify(intentAnalysis) },
              },
            ],
            usage: { prompt_tokens: 40, completion_tokens: 25 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      void init;
      throw new Error('Unexpected OpenRouter request.');
    });
    vi.stubGlobal('fetch', fetcher);
    const onSave = vi.fn(async () => true);

    render(<IntentAnalysisPanel project={makeProject()} isSaving={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Model provider'), {
      target: { value: 'openrouter' },
    });
    fireEvent.change(screen.getByLabelText('OpenRouter API key'), {
      target: { value: apiKey },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));

    expect(await screen.findByText(/connected to openrouter/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Available structured-output model')).toHaveValue(
      'test/structured-model',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Analyze original request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /acknowledge the hosted-data disclosure/i,
    );
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).endsWith('/api/v1/chat/completions')),
    ).toHaveLength(0);

    fireEvent.click(
      screen.getByLabelText(
        /I understand that analysis and option explanations send their described context from this browser to OpenRouter/i,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Analyze original request' }));

    expect(await screen.findByText('Review before adding to the brief')).toBeInTheDocument();
    expect(screen.getByText(intentAnalysis.summary)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    const chatCall = fetcher.mock.calls.find(([url]) =>
      String(url).endsWith('/api/v1/chat/completions'),
    );
    expect(chatCall).toBeDefined();
    const requestBody = JSON.parse(String(chatCall?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(requestBody.messages.at(-1)?.content).toContain(
      'Build a small local-first study planner.',
    );
    expect(window.localStorage.getItem('promptplanner.ollama.preferences.v1') ?? '').not.toContain(
      apiKey,
    );
    expect(JSON.stringify(window.localStorage)).not.toContain(apiKey);
  });
});
