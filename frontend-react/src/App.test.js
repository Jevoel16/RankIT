import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';

beforeEach(() => {
  // The community page polls public endpoints; answer with "no active event".
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ noActiveEvent: true })
    }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ThemeProvider>
          <App />
        </ThemeProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

test('renders the public community page with staff login', async () => {
  renderAt('/');

  expect(await screen.findByRole('link', { name: /^sign in$/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /sprucetrap/i })).toHaveAttribute('href', 'https://github.com/Jevoel16');
});

test('an unknown address shows the 404 page with the footer', async () => {
  renderAt('/no-such-page');

  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to live rankings' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: 'License' })).toBeInTheDocument();
  expect(document.title).toBe('Page not found · RankIT');
});

test('the footer links the accessibility statement and marks it current on that page', async () => {
  renderAt('/accessibility');

  expect(await screen.findByRole('heading', { level: 1, name: 'Accessibility' })).toBeInTheDocument();
  const footerNav = screen.getByRole('navigation', { name: 'About RankIT' });
  expect(within(footerNav).getByRole('link', { name: 'Accessibility' })).toHaveAttribute('aria-current', 'page');
  expect(document.title).toBe('Accessibility · RankIT');
});
