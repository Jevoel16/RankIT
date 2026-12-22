import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import usePersistentState, { clearUserState } from './usePersistentState';

beforeEach(() => localStorage.clear());

test('stores nothing until something is chosen', () => {
  const { result } = renderHook(() => usePersistentState('rankit_ui_admin_1', {}));
  expect(localStorage).toHaveLength(0);

  act(() => result.current[1]((prev) => ({ ...prev, section: 'users' })));
  act(() => result.current[1]((prev) => ({ ...prev, users: 'people' })));
  expect(result.current[0]).toEqual({ section: 'users', users: 'people' });
  expect(JSON.parse(localStorage.getItem('rankit_ui_admin_1'))).toEqual(result.current[0]);
});

test('reads the saved value for the current key', () => {
  localStorage.setItem('rankit_ui_admin_2', JSON.stringify('b'));
  const { result, rerender } = renderHook(({ key }) => usePersistentState(key, 'a'), {
    initialProps: { key: 'rankit_ui_admin_1' }
  });
  expect(result.current[0]).toBe('a');
  rerender({ key: 'rankit_ui_admin_2' });
  expect(result.current[0]).toBe('b');
});

test('clears per-user keys and keeps the browser ones', () => {
  localStorage.setItem('rankit_ui_admin_1', '{}');
  localStorage.setItem('rankit_ui_contestants_event_1', '""');
  localStorage.setItem('rankit_ui_community', '{}');
  localStorage.setItem('rankit_theme', 'dark');
  clearUserState();
  expect(Object.keys(localStorage).sort()).toEqual(['rankit_theme', 'rankit_ui_community']);
});
