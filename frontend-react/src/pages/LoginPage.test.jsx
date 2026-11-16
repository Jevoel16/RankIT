import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { AuthProvider } from '../hooks/useAuth';
import LoginPage from './LoginPage';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ message: 'Not signed in.' }) }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>
  );

test('shows the pending sign-up message on its own', () => {
  renderAt('/login?oauth=pending');
  expect(screen.getByRole('status')).toHaveTextContent("You're signed up.");
  expect(screen.queryByRole('alert')).toBeNull();
});

test('an error wins over the pending message instead of showing both', () => {
  renderAt('/login?oauth=pending&oauth_error=denied');
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.queryByText(/You're signed up/)).toBeNull();
});
