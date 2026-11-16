import { applyTheme, parseSavedTheme, readSavedTheme, THEME_STORAGE_KEY } from './theme';

test('only light and dark are kept; anything else means system', () => {
  expect(parseSavedTheme('light')).toBe('light');
  expect(parseSavedTheme('dark')).toBe('dark');
  for (const value of [null, undefined, '', 'system', 'Dark', 'blue']) {
    expect(parseSavedTheme(value)).toBe('system');
  }
});

test('system clears data-theme and the saved value', () => {
  applyTheme('dark');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

  applyTheme('system');
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  expect(readSavedTheme()).toBe('system');
});
