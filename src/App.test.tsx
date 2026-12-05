import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the PromptPlanner foundation screen', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: /think it through\. then prompt\./i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/discover what is missing/i)).toBeInTheDocument();
    expect(screen.getByText(/foundation workspace · pp-001/i)).toBeInTheDocument();
  });
});
