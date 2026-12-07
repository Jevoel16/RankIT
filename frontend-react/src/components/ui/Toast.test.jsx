import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast';

let toast;
function Grab() {
  toast = useToast();
  return null;
}

const renderToasts = () =>
  render(
    <ToastProvider>
      <Grab />
    </ToastProvider>
  );

describe('ToastProvider', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows toasts in a named notifications region', () => {
    renderToasts();
    act(() => toast.success('Scores saved'));
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region).toHaveTextContent('Scores saved');
  });

  it('times out success toasts', () => {
    renderToasts();
    act(() => toast.success('Scores saved'));
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.queryByText('Scores saved')).toBeNull();
  });

  it('keeps error toasts until they are dismissed', () => {
    renderToasts();
    act(() => toast.error('Could not save scores'));
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save scores');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('holds toasts while a modal dialog is open', () => {
    renderToasts();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    act(() => toast.success('Deduction filed'));
    expect(screen.queryByText('Deduction filed')).toBeNull();
    dialog.remove();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByText('Deduction filed')).toBeInTheDocument();
  });

  it('waits while focus is inside a toast', () => {
    renderToasts();
    act(() => toast.info('Event locked'));
    screen.getByRole('button', { name: 'Dismiss notification' }).focus();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByText('Event locked')).toBeInTheDocument();
    act(() => document.activeElement.blur());
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText('Event locked')).toBeNull();
  });
});
