import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Modal from './Modal';

function Harness({ onClose = () => {} }) {
  const [open, setOpen] = useState(true);
  return (
    <Modal
      open={open}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
      title="Reset password"
      description="They will be signed out."
    >
      <input aria-label="New password" />
    </Modal>
  );
}

describe('Modal', () => {
  it('opens as a native modal dialog named by its title', () => {
    render(<Harness />);
    const dialog = screen.getByRole('dialog', { name: 'Reset password' });
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAccessibleDescription('They will be signed out.');
  });

  it('closes from the close button', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tells the parent when the browser closes it (Escape or backdrop)', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    screen.getByRole('dialog').close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not call onClose again when the parent closes it', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open onClose={onClose} title="Report">
        body
      </Modal>
    );
    rerender(
      <Modal open={false} onClose={onClose} title="Report">
        body
      </Modal>
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
