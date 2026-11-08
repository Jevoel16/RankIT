import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { fetchAnalyticsOverview, fetchUsers } from '../../api';
import { ToastProvider } from '../../components/ui';
import AnalyticsPanel from './AnalyticsPanel';

vi.mock('../../api', () => ({ fetchAnalyticsOverview: vi.fn(), fetchUsers: vi.fn() }));

const renderPanel = () =>
  render(
    <ToastProvider>
      <AnalyticsPanel />
    </ToastProvider>
  );

beforeEach(() => {
  vi.mocked(fetchUsers).mockResolvedValue([]);
});

test('shows an error instead of zero totals when loading fails, and retries', async () => {
  vi.mocked(fetchAnalyticsOverview).mockRejectedValueOnce(new Error('Server error'));
  renderPanel();

  const [error] = await screen.findAllByText('Server error', { selector: '.ui-empty__title' });
  expect(error.closest('[role="alert"]')).toBeInTheDocument();
  expect(screen.queryByText('Users')).not.toBeInTheDocument();

  vi.mocked(fetchAnalyticsOverview).mockResolvedValueOnce({ totals: { users: 7 } });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('7')).toBeInTheDocument();
});
