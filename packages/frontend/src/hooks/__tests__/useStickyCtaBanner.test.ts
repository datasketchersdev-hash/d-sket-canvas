/**
 * useStickyCtaBanner Unit Tests — #1204 MVVM ViewModel
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import { useStickyCtaBanner } from '../useStickyCtaBanner';

describe('useStickyCtaBanner', () => {
  const originalScrollY = window.scrollY;
  const originalInnerHeight = window.innerHeight;

  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: originalScrollY });
  });

  it('toggles visible after scrollY exceeds 80vh and resets when scrolled back', () => {
    const { result } = renderHook(() => useStickyCtaBanner());

    // 초기: 0 < 800 → false
    expect(result.current.visible).toBe(false);

    // 80vh 미만 (799) → 여전히 false
    act(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 799 });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(result.current.visible).toBe(false);

    // 80vh 초과 (801) → true
    act(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 801 });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(result.current.visible).toBe(true);

    // 위로 다시 스크롤 → false
    act(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 100 });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(result.current.visible).toBe(false);
  });
});
