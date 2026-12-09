import { fireEvent, render, screen, within } from '@testing-library/react';
import { act } from 'react';
import { Link, MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast, useToastStore } from '@/store/toastStore';
import { ToastContainer } from '../Toast';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => (key === 'close' ? '닫기' : key) }),
}));

const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

describe('ToastContainer', () => {
  beforeEach(() => useToastStore.getState().clearToasts());

  it('moves the shared stack only on canvas editor routes', () => {
    toast.info('Item deleted');
    const { container } = render(
      <MemoryRouter initialEntries={['/settings']} future={routerFuture}>
        <Link to="/canvas/guest">Open guest canvas</Link>
        <Link to="/canvas/123">Open saved canvas</Link>
        <Link to="/settings">Open settings</Link>
        <ToastContainer />
      </MemoryRouter>
    );

    const stack = () => container.querySelector('[data-toast-position]');
    expect(stack()).toHaveAttribute('data-toast-position', 'page');

    fireEvent.click(screen.getByRole('link', { name: 'Open guest canvas' }));
    expect(stack()).toHaveAttribute('data-toast-position', 'canvas');
    expect(within(screen.getByRole('region')).getByText('Item deleted')).toBeVisible();

    fireEvent.click(screen.getByRole('link', { name: 'Open saved canvas' }));
    expect(stack()).toHaveAttribute('data-toast-position', 'canvas');

    fireEvent.click(screen.getByRole('link', { name: 'Open settings' }));
    expect(stack()).toHaveAttribute('data-toast-position', 'page');
  });

  it('shows the title and description and runs the action once before dismissing', () => {
    const onClick = vi.fn();
    toast.info('Item deleted', 'A note was removed from the canvas.', { label: 'Undo', onClick });
    render(
      <MemoryRouter initialEntries={['/canvas/guest']} future={routerFuture}>
        <ToastContainer />
      </MemoryRouter>
    );

    const viewport = within(screen.getByRole('region'));
    expect(viewport.getByText('Item deleted')).toBeVisible();
    expect(viewport.getByText('A note was removed from the canvas.')).toBeVisible();

    fireEvent.click(viewport.getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(viewport.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('dismisses only the notification whose close button was pressed', () => {
    toast.success('Canvas saved');
    const secondId = toast.error('Upload failed');
    render(
      <MemoryRouter future={routerFuture}>
        <ToastContainer />
      </MemoryRouter>
    );

    const viewport = within(screen.getByRole('region'));
    const savedToast = viewport.getByText('Canvas saved').closest('li')!;
    fireEvent.click(within(savedToast).getByRole('button', { name: '닫기' }));

    expect(viewport.queryByText('Canvas saved')).toBeNull();
    expect(viewport.getByText('Upload failed')).toBeVisible();
    expect(useToastStore.getState().toasts.map(({ id }) => id)).toEqual([secondId]);
  });

  it('pauses automatic dismissal while the action has keyboard focus', () => {
    vi.useFakeTimers();
    try {
      toast.info('Item deleted', undefined, { label: 'Undo', onClick: vi.fn() });
      render(
        <MemoryRouter future={routerFuture}>
          <button type="button">Return to canvas</button>
          <ToastContainer />
        </MemoryRouter>
      );

      const undo = screen.getByRole('button', { name: 'Undo' });
      act(() => undo.focus());
      act(() => vi.advanceTimersByTime(5000));
      expect(undo).toHaveFocus();

      act(() => screen.getByRole('button', { name: 'Return to canvas' }).focus());
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
