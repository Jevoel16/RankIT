import { useTheme } from '../hooks/useTheme';
import { THEMES } from '../lib/theme';

export default function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();

  return (
    <div className="theme-switcher" role="group" aria-label="Theme">
      {THEMES.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={preference === option.id}
          aria-label={option.label}
          title={option.label}
          className="theme-switcher__btn"
          onClick={() => setPreference(option.id)}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
            {option.icon.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </button>
      ))}
    </div>
  );
}
