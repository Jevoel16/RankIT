import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

const isOutside = (event, dialog) => {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
  );
};

// Native modal <dialog>: the browser handles the focus trap, Escape, inert page and focus return.
export default function Modal({ open, onClose, title, description, footer, size = 'md', children, className = '' }) {
  const dialogRef = useRef(null);
  const openRef = useRef(open);
  const onCloseRef = useRef(onClose);
  const pressedOutside = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    openRef.current = open;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Escape and backdrop clicks close the dialog natively; tell the parent so its state follows.
  const handleNativeClose = () => {
    if (openRef.current) onCloseRef.current?.();
  };

  // Safari has no closedby yet, so check that the press and release both landed on the backdrop.
  const fallbackHandlers = supportsClosedBy
    ? {}
    : {
        onPointerDown: (event) => {
          pressedOutside.current = isOutside(event, event.currentTarget);
        },
        onPointerUp: (event) => {
          if (pressedOutside.current && isOutside(event, event.currentTarget)) onCloseRef.current?.();
        }
      };

  return createPortal(
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={`ui-modal ui-modal--${size} ${className}`.trim()}
      onClose={handleNativeClose}
      {...fallbackHandlers}
    >
      {open && (
        <>
          <header className="ui-modal__header">
            <h1 id={titleId} className="ui-modal__title">
              {title}
            </h1>
            <button type="button" className="ui-icon-btn" aria-label="Close dialog" onClick={onClose}>
              <CloseIcon />
            </button>
          </header>
          {description && (
            <p id={descriptionId} className="ui-modal__description">
              {description}
            </p>
          )}
          <div className="ui-modal__body">{children}</div>
          {footer && <footer className="ui-modal__footer">{footer}</footer>}
        </>
      )}
    </dialog>,
    document.body
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z" />
    </svg>
  );
}
