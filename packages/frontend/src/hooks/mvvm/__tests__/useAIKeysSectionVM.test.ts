import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

let isAuthenticated = true;

vi.mock('@/store/authStore', () => ({
  useIsAuthenticated: () => isAuthenticated,
}));

let theme: 'light' | 'dark' | 'system' = 'light';

vi.mock('@/store/settingsStore', () => ({
  useTheme: () => theme,
}));

import { useAIKeysSectionVM } from '../useAIKeysSectionVM';

describe('useAIKeysSectionVM', () => {
  beforeEach(() => {
    isAuthenticated = true;
    theme = 'light';
  });

  it('returns isAuthenticated from authStore', () => {
    const { result } = renderHook(() => useAIKeysSectionVM());
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('isDark=false for light theme', () => {
    const { result } = renderHook(() => useAIKeysSectionVM());
    expect(result.current.isDark).toBe(false);
  });

  it('isDark=true for explicit dark theme', () => {
    theme = 'dark';
    const { result } = renderHook(() => useAIKeysSectionVM());
    expect(result.current.isDark).toBe(true);
  });

  it('isDark resolves system theme via prefers-color-scheme', () => {
    theme = 'system';
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    const { result } = renderHook(() => useAIKeysSectionVM());
    expect(result.current.isDark).toBe(true);
    matchMediaSpy.mockRestore();
  });
});
