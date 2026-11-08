import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Leaderboard } from './CommunityHome';

test('says rankings are unavailable instead of showing an empty board when loading fails', () => {
  render(<Leaderboard rows={[]} error="Timeout" emptyTitle="No category points yet" />);
  expect(screen.getByRole('alert')).toHaveTextContent(/unavailable/i);
  expect(screen.queryByText('No category points yet')).not.toBeInTheDocument();
});
