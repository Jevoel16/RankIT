import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'rankit_ui_';
// The public page's choice belongs to the browser, not to an account.
export const COMMUNITY_KEY = `${PREFIX}community`;

const read = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : JSON.parse(saved);
  } catch (_error) {
    return fallback;
  }
};

// The other keys hold a user id, so signing out removes them.
export function clearUserState() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX) && key !== COMMUNITY_KEY)
      .forEach((key) => localStorage.removeItem(key));
  } catch (_error) {
    // Storage unavailable; nothing to clear.
  }
}

// useState that survives reloads (per browser). Use for UI conveniences such as the open tab,
// never for data that must be shared or trusted. Nothing is stored until the setter is called.
export default function usePersistentState(key, fallback) {
  const [value, setValue] = useState(() => read(key, fallback));
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    setValue(read(key, fallback));
    // Re-read only when the key changes (e.g. another user signs in on this browser).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const save = useCallback(
    (next) => {
      latest.current = typeof next === 'function' ? next(latest.current) : next;
      setValue(latest.current);
      try {
        localStorage.setItem(key, JSON.stringify(latest.current));
      } catch (_error) {
        // Storage can be full or disabled; the UI still works without it.
      }
    },
    [key]
  );

  return [value, save];
}
