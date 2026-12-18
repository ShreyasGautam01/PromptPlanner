import type { TaskCategory } from '../../domain/project/project.schema';

export type StarterTemplateCategory = Extract<
  TaskCategory,
  'research' | 'writing' | 'data_analysis' | 'debugging' | 'learning' | 'business'
>;

export interface ProjectStarterTemplate {
  category: StarterTemplateCategory;
  label: string;
  description: string;
  content: string;
}

/**
 * Starter outlines are editable request text, not accepted requirements or
 * structured project records. The user can change or remove every line.
 */
export const PROJECT_STARTER_TEMPLATES: readonly ProjectStarterTemplate[] = [
  {
    category: 'research',
    label: 'Research plan',
    description: 'Frame a question, scope, evidence, and expected output.',
    content: [
      'Research objective',
      '- Main question or topic: [What do you want to investigate?]',
      '- Context and reason for the research: [Why does it matter?]',
      '- Scope and exclusions: [What should be included or left out?]',
      '- Evidence and source preferences: [Which sources or evidence matter?]',
      '- Expected output: [What should the research deliver?]',
      '- Quality checks: [How should claims and sources be evaluated?]',
    ].join('\n'),
  },
  {
    category: 'writing',
    label: 'Writing brief',
    description: 'Clarify audience, message, format, and voice.',
    content: [
      'Writing objective',
      '- Topic and central message: [What should the reader understand?]',
      '- Intended audience: [Who will read this?]',
      '- Format and approximate length: [What kind of piece is needed?]',
      '- Tone and style: [How should it sound?]',
      '- Essential points or evidence: [What must be covered?]',
      '- Exclusions: [What should be avoided?]',
      '- Success criteria: [What would make the writing effective?]',
    ].join('\n'),
  },
  {
    category: 'data_analysis',
    label: 'Data analysis plan',
    description: 'Define the data, analytical questions, methods, and checks.',
    content: [
      'Data analysis objective',
      '- Dataset and source: [What data is available and where does it come from?]',
      '- Questions to answer: [What decisions or insights are needed?]',
      '- Unit of analysis and key variables: [What does each row represent?]',
      '- Data quality concerns: [Missing values, duplicates, bias, or other limitations?]',
      '- Methods already selected: [Any required methods, or leave this open?]',
      '- Expected outputs: [Tables, visualizations, model, or written findings?]',
      '- Validation checks: [How should results be checked?]',
    ].join('\n'),
  },
  {
    category: 'debugging',
    label: 'Debugging report',
    description: 'Capture expected behavior, reproduction, evidence, and environment.',
    content: [
      'Debugging objective',
      '- Expected behavior: [What should happen?]',
      '- Actual behavior: [What happens instead?]',
      '- Reproduction steps: [How can the issue be triggered?]',
      '- Error messages or logs: [What evidence is available?]',
      '- Environment and versions: [Where does it happen?]',
      '- Recent changes: [What changed before the issue appeared?]',
      '- Constraints: [What must a fix preserve or avoid?]',
    ].join('\n'),
  },
  {
    category: 'learning',
    label: 'Learning plan',
    description: 'Set learning outcomes, prerequisites, practice, and checks.',
    content: [
      'Learning objective',
      '- Topic or concept: [What do you want to learn?]',
      '- Current familiarity: [What do you already understand?]',
      '- Target outcome and depth: [What should you be able to explain or do?]',
      '- Prerequisites or known gaps: [What should be reviewed first?]',
      '- Preferred explanations and practice: [Examples, exercises, projects, or dialogue?]',
      '- Scope or time constraints: [What limits should the plan respect?]',
      '- Understanding checks: [How should mastery be tested?]',
    ].join('\n'),
  },
  {
    category: 'business',
    label: 'Business brief',
    description: 'Frame an initiative, its audience, value, constraints, operations, and success measures.',
    content: [
      'Business objective',
      '- Problem or opportunity: [What need or opportunity are you addressing?]',
      '- Intended customers or stakeholders: [Who is affected or served?]',
      '- Desired value or outcome: [What should improve, and for whom?]',
      '- Offering or initiative scope: [What product, service, event, or change is included or excluded?]',
      '- Budget and resources: [What budget, people, capacity, and non-negotiable limits apply?]',
      '- Timing and dependencies: [Which dates or deadlines are fixed, and which preferences are flexible?]',
      '- Delivery and operations: [How will the initiative be delivered, supported, and maintained?]',
      '- Risks and assumptions: [What could prevent success, and what needs validation?]',
      '- Success measures: [Which observable indicators will show whether the objective was achieved?]',
      '- Expected deliverables: [What plan, analysis, or materials are needed?]',
    ].join('\\n'),
  },
] as const;

export function getProjectStarterTemplate(category: string): ProjectStarterTemplate | undefined {
  return PROJECT_STARTER_TEMPLATES.find((template) => template.category === category);
}

/**
 * Append an outline without trimming or rewriting any existing user text.
 */
export function appendProjectStarterTemplate(
  request: string,
  template: ProjectStarterTemplate,
): string {
  if (request.length === 0) {
    return template.content;
  }

  const separator = request.endsWith('\n\n') ? '' : request.endsWith('\n') ? '\n' : '\n\n';
  return request + separator + template.content;
}
