import '@/__tests__/i18nForTests';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { act } from 'react';
import { OfflineBanner } from '../OfflineBanner';

describe('OfflineBanner', () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');

  function setOnLine(value: boolean) {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => value,
    });
  }

  beforeEach(() => {
    setOnLine(true);
    vi.useFakeTimers();
  });

  afterEach(() => {
    if (originalOnLine) {
      Object.defineProperty(navigator, 'onLine', originalOnLine);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders nothing when online', () => {
    setOnLine(true);
    const { container } = render(<OfflineBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('shows offline banner when navigator.onLine is false on mount', () => {
    setOnLine(false);
    render(<OfflineBanner />);
    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
    expect(screen.getByText(/인터넷 연결이 끊어졌습니다/)).toBeInTheDocument();
  });

  it('shows offline banner when offline event fires', () => {
    setOnLine(true);
    render(<OfflineBanner />);
    expect(screen.queryByTestId('offline-banner')).toBeNull();

    act(() => {
      setOnLine(false);
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
  });

  it('shows restored banner when online event fires after offline', () => {
    setOnLine(false);
    render(<OfflineBanner />);

    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();
    expect(screen.getByText(/인터넷 연결이 복원되었습니다/)).toBeInTheDocument();
  });

  it('auto-hides restored banner after 3 seconds', () => {
    setOnLine(false);
    render(<OfflineBanner />);

    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.getByTestId('offline-banner')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('dismisses offline banner on close button click', () => {
    setOnLine(false);
    render(<OfflineBanner />);

    const closeBtn = screen.getByRole('button', { name: /오프라인 알림 닫기/ });
    fireEvent.click(closeBtn);

    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('does not show close button on restored banner', () => {
    setOnLine(false);
    render(<OfflineBanner />);

    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.queryByRole('button', { name: /오프라인 알림 닫기/ })).toBeNull();
  });
});
