import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { ConnectedAccountsModal, OAuthButtons, oauthErrorMessage } from './OAuth';

const respond = (body) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => body
    }))
  );

afterEach(() => vi.unstubAllGlobals());

test('shows a button for each provider the server enables', async () => {
  respond({ providers: [{ id: 'github', label: 'GitHub' }] });
  render(<OAuthButtons />);

  const link = await screen.findByRole('link', { name: /continue with github/i });
  expect(link).toHaveAttribute('href', '/api/auth/github/start');
  expect(screen.queryByRole('link', { name: /google/i })).not.toBeInTheDocument();
});

test('renders nothing when no provider is configured', async () => {
  respond({ providers: [] });
  const { container } = render(<OAuthButtons />);
  await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
});

test('reserves space while providers load', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {}))
  );
  const { container } = render(<OAuthButtons />);
  expect(container.querySelector('.oauth[aria-busy="true"] .ui-skeleton')).toBeInTheDocument();
});

test('maps unknown error codes to a generic message', () => {
  expect(oauthErrorMessage('pending')).toMatch(/assign your role/i);
  expect(oauthErrorMessage('<script>')).toBe('Sign-in failed. Please try again.');
});

test('asks for the password before unlinking, and shows a wrong one', async () => {
  const github = { id: 'github', label: 'GitHub', linked: true, account: 'ana-c' };
  const fetchMock = vi.fn(async (_url, options) => {
    const refused = options.method === 'DELETE';
    return {
      ok: !refused,
      status: refused ? 403 : 200,
      headers: { get: () => 'application/json' },
      json: async () => (refused ? { message: 'Wrong password.' } : { hasPassword: true, providers: [github] })
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<ConnectedAccountsModal open username="ana" onClose={() => {}} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Unlink GitHub' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.change(screen.getByLabelText(/your password, to unlink github/i), { target: { value: 'a-guess' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Unlink GitHub' })[1]);
  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password.');
  expect(fetchMock).toHaveBeenLastCalledWith(
    '/api/auth/github/link',
    expect.objectContaining({ method: 'DELETE', body: JSON.stringify({ password: 'a-guess' }) })
  );
});
