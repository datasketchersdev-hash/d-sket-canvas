import { act } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePwaInstallPrompt } from '../usePwaInstallPrompt';

describe('usePwaInstallPrompt', () => {
  const originalMatchMedia = window.matchMedia;
  const originalStandalone = Object.getOwnPropertyDescriptor(navigator, 'standalone');

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    });
    if (originalStandalone) {
      Object.defineProperty(navigator, 'standalone', originalStandalone);
    } else {
      delete (navigator as Navigator & { standalone?: boolean }).standalone;
    }
  });

  function mockDisplayModeStandalone(matches: boolean) {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)' ? matches : false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }

  it('captures beforeinstallprompt and runs prompt on install', async () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    event.preventDefault = vi.fn();

    const { result } = renderHook(() => usePwaInstallPrompt());

    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(result.current.canInstall).toBe(true);

    await act(async () => {
      await result.current.install();
    });

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
  });

  it('clears the install CTA when the browser prompt rejects', async () => {
    mockDisplayModeStandalone(false);
    const prompt = vi.fn().mockRejectedValue(new Error('prompt dismissed'));
    const event = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    event.prompt = prompt;
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    event.preventDefault = vi.fn();

    const { result } = renderHook(() => usePwaInstallPrompt());

    act(() => {
      window.dispatchEvent(event);
    });

    expect(result.current.canInstall).toBe(true);

    await act(async () => {
      await expect(result.current.install()).resolves.toBeUndefined();
    });

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
  });

  it('ignores install prompts when already running in standalone display mode', () => {
    mockDisplayModeStandalone(true);
    const event = new Event('beforeinstallprompt');
    event.preventDefault = vi.fn();

    const { result } = renderHook(() => usePwaInstallPrompt());

    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(result.current.canInstall).toBe(false);
  });

  it('ignores install prompts when iOS Safari reports standalone mode', () => {
    mockDisplayModeStandalone(false);
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: true,
    });
    const event = new Event('beforeinstallprompt');
    event.preventDefault = vi.fn();

    const { result } = renderHook(() => usePwaInstallPrompt());

    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(result.current.canInstall).toBe(false);
  });

  it('clears the install CTA after appinstalled fires', () => {
    mockDisplayModeStandalone(false);
    const event = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    event.preventDefault = vi.fn();

    const { result } = renderHook(() => usePwaInstallPrompt());

    act(() => {
      window.dispatchEvent(event);
    });

    expect(result.current.canInstall).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(result.current.canInstall).toBe(false);
  });
});
