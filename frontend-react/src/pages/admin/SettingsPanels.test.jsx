import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fetchCommunityAccess } from '../../api';
import { ToastProvider } from '../../components/ui';
import { CommunityAccessPanel } from './SettingsPanels';

vi.mock('../../api', () => ({
  fetchAdminBackup: vi.fn(),
  fetchCommunityAccess: vi.fn(),
  logPdfDownload: vi.fn(),
  updateCommunityAccess: vi.fn(),
  updateCommunityEventAccess: vi.fn()
}));

test('shows an error instead of an endless skeleton when settings fail to load', async () => {
  vi.mocked(fetchCommunityAccess).mockRejectedValueOnce(new Error('Forbidden'));
  const { container } = render(
    <ToastProvider>
      <CommunityAccessPanel />
    </ToastProvider>
  );

  const [error] = await screen.findAllByText('Forbidden', { selector: '.ui-empty__title' });
  expect(error.closest('[role="alert"]')).toBeInTheDocument();
  expect(container.querySelector('.ui-skeleton')).not.toBeInTheDocument();
});
