import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon } from './Modal';

const ToastContext = createContext(null);
// Errors stay until dismissed so nobody misses them; the rest time out.
const DURATION_MS = { success: 3500, info: 4000, error: null };
const supportsPopover = typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const regionRef = useRef(null);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((toast) => toast.id !== id)), []);

  // Wait while focus is inside the toasts, so a keyboard user can reach the close button.
  const dismissLater = useCallback(
    (id, ms) => {
      window.setTimeout(() => {
        if (regionRef.current?.contains(document.activeElement)) dismissLater(id, 1000);
        else dismiss(id);
      }, ms);
    },
    [dismiss]
  );

  const add = useCallback(
    (type, message) => {
      const id = nextId.current++;
      // Keep at most four on screen so a burst of errors can't cover the page.
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
      const ms = type in DURATION_MS ? DURATION_MS[type] : 4000;
      if (ms) dismissLater(id, ms);
    },
    [dismissLater]
  );

  // An open modal makes the page inert, so a toast shown behind it is never announced. Hold it until the modal closes.
  const showWhenNoModal = useCallback(
    (type, message) => {
      if (!document.querySelector('dialog[open]')) add(type, message);
      else window.setTimeout(() => showWhenNoModal(type, message), 200);
    },
    [add]
  );
  const show = useCallback(
    (type, message) => {
      if (message) showWhenNoModal(type, message);
    },
    [showWhenNoModal]
  );

  useEffect(() => {
    if (supportsPopover) regionRef.current?.showPopover();
  }, []);

  const api = useMemo(
    () => ({
      success: (message) => show('success', message),
      error: (message) => show('error', message),
      info: (message) => show('info', message),
      dismiss
    }),
    [show, dismiss]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        ref={regionRef}
        popover="manual"
        role="region"
        aria-label="Notifications"
        className="ui-toasts"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`ui-toast ui-toast--${toast.type}`}
            role={toast.type === 'error' ? 'alert' : 'status'}
          >
            <span className="ui-toast__message">{toast.message}</span>
            <button
              type="button"
              className="ui-icon-btn"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
            >
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
