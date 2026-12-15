import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { addAiGapAnalysisQuestions } from '../../domain/project/project.commands';
import { parseProjectBrief } from '../../domain/project/project.schema';
import { FakeModelProvider } from '../../providers/testing/fake-model-provider';
import type { EvaluationProviderSession } from '../../evaluation/provider-session';
import { createProject } from '../../domain/project/project.lifecycle';
import type { ProjectBrief } from '../../domain/project/project.schema';
import { ClarificationPanel } from './ClarificationPanel';

const timestamp = '2025-12-06T12:00:00.000Z';

function makeProject(
  questions: Array<{
    id: string;
    prompt: string;
    whyItMatters: string;
    responseType: 'single_choice' | 'multiple_choice' | 'free_text' | 'confirmation';
    priority: { impact: number; uncertainty: number; dependency: number };
    options: Array<{
      id: string;
      label: string;
      description?: string;
      tradeoffs: string[];
    }>;
    recommendedOptionId?: string;
    relatedRequirementIds: string[];
  }>,
): ProjectBrief {
  const created = createProject(
    {
      id: 'clarification-ui-project',
      originalRequest: 'Build a private study planner for one person.',
      workflowMode: 'deep_planning',
      taskCategory: 'software',
    },
    { actor: 'user', now: timestamp },
  );

  return addAiGapAnalysisQuestions(
    created,
    { questions },
    { actor: 'ai', now: '2025-12-06T12:01:00.000Z' },
  );
}

const singleChoice = {
  id: 'question-storage',
  prompt: 'Where should the planner store its data?',
  whyItMatters: 'This changes the privacy, synchronization, and operating-cost model.',
  responseType: 'single_choice' as const,
  priority: { impact: 5, uncertainty: 4, dependency: 3 },
  options: [
    {
      id: 'local',
      label: 'Local-only storage',
      description: 'Keep data in this browser profile.',
      tradeoffs: ['No cloud synchronization between devices.'],
    },
    {
      id: 'cloud',
      label: 'Hosted synchronization',
      description: 'Store data in a remote service.',
      tradeoffs: ['Requires a backend and trust in the host.'],
    },
  ],
  recommendedOptionId: 'local',
  relatedRequirementIds: [],
};

describe('ClarificationPanel', () => {
  it('explains a question, shows option trade-offs, and saves a user-selected answer', async () => {
    const project = makeProject([singleChoice]);
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ClarificationPanel project={project} isSaving={false} onSave={onSave} />);

    expect(screen.getByText(singleChoice.whyItMatters)).toBeInTheDocument();
    expect(screen.getByText('No cloud synchronization between devices.')).toBeInTheDocument();
    expect(screen.getByText('Recommended')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText(/Local-only storage/));
    fireEvent.change(screen.getByLabelText('Additional context or custom answer'), {
      target: { value: 'The first release must work offline.' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Save answer to question: ' + singleChoice.prompt,
      }),
    );

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.questions[0]).toEqual(
      expect.objectContaining({
        status: 'answered',
        response: expect.objectContaining({
          selectedOptionIds: ['local'],
          text: 'The first release must work offline.',
        }),
      }),
    );
    expect(project.questions[0]?.status).toBe('open');
  });

  it('explains options after a question has been answered without reopening or saving the answer', async () => {
    const project = makeProject([singleChoice]);
    const answeredProject = parseProjectBrief({
      ...project,
      questions: project.questions.map((question) => ({
        ...question,
        status: 'answered',
        response: { selectedOptionIds: ['local'], answeredAt: '2025-12-06T12:02:00.000Z' },
      })),
    });
    const explanation = {
      explanation: 'Local-only storage keeps records in the current browser profile.',
      bestFitWhen: ['The first release must work offline.'],
      tradeoffsAndRisks: ['There is no automatic cross-device synchronization.'],
      unknownsToVerify: ['Define a backup and recovery path.'],
      fitAssessment: 'conditional_fit' as const,
      fitRationale: 'The offline requirement is explicit, but data portability still needs a plan.',
    };
    const session: EvaluationProviderSession = {
      provider: new FakeModelProvider({ respond: () => explanation }),
      providerKind: 'ollama',
      model: 'fake-model',
    };
    const onSave = vi.fn(async () => true);

    render(
      <ClarificationPanel
        project={answeredProject}
        isSaving={false}
        onSave={onSave}
        session={session}
        hostedDisclosureAccepted={false}
      />,
    );

    const explainButtons = screen.getAllByRole('button', { name: 'Explain this option' });
    expect(explainButtons).toHaveLength(2);
    fireEvent.click(explainButtons[0]!);

    expect(await screen.findByText(explanation.explanation)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(answeredProject.questions[0]?.status).toBe('answered');
    expect(answeredProject.questions[0]?.response?.selectedOptionIds).toEqual(['local']);
  });
  it('supports a custom free-text answer without any selectable options', async () => {
    const question = {
      id: 'question-success',
      prompt: 'What outcome would make the first release useful?',
      whyItMatters: 'The success condition determines which behavior should be prioritized.',
      responseType: 'free_text' as const,
      priority: { impact: 4, uncertainty: 5, dependency: 2 },
      options: [],
      relatedRequirementIds: [],
    };
    const project = makeProject([question]);
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ClarificationPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Your answer'), {
      target: { value: 'I can create a weekly plan and review my completed sessions.' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Save answer to question: ' + question.prompt,
      }),
    );

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.questions[0]?.response?.text).toBe(
      'I can create a weekly plan and review my completed sessions.',
    );
  });

  it('lets the user defer an open question without answering it', async () => {
    const project = makeProject([singleChoice]);
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ClarificationPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Defer question: ' + singleChoice.prompt,
      }),
    );

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.questions[0]?.status).toBe('deferred');
    expect(savedProjects[0]?.questions[0]?.response).toBeUndefined();
  });

  it('lets the user skip a deferred question without treating it as answered', async () => {
    const base = createProject(
      {
        id: 'clarification-skip-project',
        originalRequest: 'Build a private study planner.',
        workflowMode: 'quick_refinement',
      },
      { actor: 'user', now: timestamp },
    );
    const opened = addAiGapAnalysisQuestions(
      base,
      { questions: [singleChoice] },
      { actor: 'ai', now: '2025-12-06T12:01:00.000Z' },
    );
    const project = {
      ...opened,
      questions: opened.questions.map((question) => ({
        ...question,
        status: 'deferred' as const,
      })),
    };
    const savedProjects: ProjectBrief[] = [];
    const onSave = vi.fn(async (nextProject: ProjectBrief) => {
      savedProjects.push(nextProject);
      return true;
    });

    render(<ClarificationPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Skip question: ' + singleChoice.prompt,
      }),
    );

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(savedProjects[0]?.questions[0]?.status).toBe('skipped');
    expect(savedProjects[0]?.questions[0]?.response).toBeUndefined();
  });

  it('does not save when a custom answer is blank', () => {
    const question = {
      id: 'question-free',
      prompt: 'Describe the required workflow.',
      whyItMatters: 'The workflow determines the minimum viable feature set.',
      responseType: 'free_text' as const,
      priority: { impact: 3, uncertainty: 4, dependency: 3 },
      options: [],
      relatedRequirementIds: [],
    };
    const project = makeProject([question]);
    const onSave = vi.fn(async () => true);

    render(<ClarificationPanel project={project} isSaving={false} onSave={onSave} />);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Save answer to question: ' + question.prompt,
      }),
    );

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an answer');
  });
});
