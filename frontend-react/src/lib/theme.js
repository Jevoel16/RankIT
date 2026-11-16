export const THEME_STORAGE_KEY = 'rankit_theme';

export const THEMES = Object.freeze([
  { id: 'system', label: 'System', icon: ['M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'] },
  {
    id: 'light',
    label: 'Light',
    icon: [
      'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
      'M12 2v2',
      'M12 20v2',
      'M4.9 4.9l1.4 1.4',
      'M17.7 17.7l1.4 1.4',
      'M2 12h2',
      'M20 12h2',
      'M4.9 19.1l1.4-1.4',
      'M17.7 6.3l1.4-1.4'
    ]
  },
  { id: 'dark', label: 'Dark', icon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'] }
]);

// Anything but a saved light or dark choice means "follow the system".
export function parseSavedTheme(value) {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function readSavedTheme() {
  try {
    return parseSavedTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked; the choice still applies for this visit.
  }
}
