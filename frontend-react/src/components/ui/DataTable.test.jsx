import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DataTable from './DataTable';

const columns = [{ key: 'name', header: 'Name' }];

test('shows the error with a retry button instead of the empty state', () => {
  const onRetry = vi.fn();
  render(<DataTable columns={columns} rows={[]} error="Network down" onRetry={onRetry} emptyTitle="Nothing here" />);

  expect(screen.getByRole('alert')).toHaveTextContent('Network down');
  expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

test('shows a skeleton, not the empty state, while the first load runs', () => {
  const { container } = render(<DataTable columns={columns} rows={[]} loading emptyTitle="Nothing here" />);

  expect(container.querySelector('.ui-skeleton')).toBeInTheDocument();
  expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
});

test('keeps showing rows during a reload', () => {
  render(<DataTable columns={columns} rows={[{ id: 1, name: 'Ana' }]} loading />);
  expect(screen.getByText('Ana')).toBeInTheDocument();
});

test('shows the empty state once loaded with no rows', () => {
  render(<DataTable columns={columns} rows={[]} emptyTitle="Nothing here" />);
  expect(screen.getByText('Nothing here')).toBeInTheDocument();
});
