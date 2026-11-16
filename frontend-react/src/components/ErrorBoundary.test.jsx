import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import ErrorBoundary from './ErrorBoundary';

function Broken() {
  throw new Error('boom');
}

test('a render error shows the recovery screen instead of a blank page', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>
  );

  expect(screen.getByRole('heading', { name: 'This screen hit an error' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  vi.restoreAllMocks();
});
