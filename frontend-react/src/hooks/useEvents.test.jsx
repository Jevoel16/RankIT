import { renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { fetchEvents } from '../api';
import useEvents from './useEvents';

vi.mock('../api', () => ({ fetchEvents: vi.fn() }));

test('exposes the load error and clears it on a successful reload', async () => {
  vi.mocked(fetchEvents).mockRejectedValueOnce(new Error('Offline'));
  const onError = vi.fn();
  const { result } = renderHook(() => useEvents({ onError }));

  await waitFor(() => expect(result.current.error).toBe('Offline'));
  expect(onError).toHaveBeenCalledWith('Offline');
  expect(result.current.loading).toBe(false);

  vi.mocked(fetchEvents).mockResolvedValueOnce([{ _id: 'e1' }]);
  await result.current.reload();
  await waitFor(() => expect(result.current.error).toBe(''));
  expect(result.current.events).toHaveLength(1);
});
