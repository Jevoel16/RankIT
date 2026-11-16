import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { applyTheme, parseSavedTheme, readSavedTheme } from '../lib/theme';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(readSavedTheme);

  useEffect(() => {
    applyTheme(preference);
  }, [preference]);

  const value = useMemo(
    () => ({ preference, setPreference: (next) => setPreference(parseSavedTheme(next)) }),
    [preference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
