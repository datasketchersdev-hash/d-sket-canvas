/**
 * useCanvasWatermark Unit Tests — #1263 MVVM ViewModel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const mockIsPro = vi.fn();
vi.mock('@/hooks/usePlanLimits', () => ({
  usePlanLimits: () => ({ isPro: mockIsPro() }),
}));

import { useCanvasWatermark } from '../useCanvasWatermark';

describe('useCanvasWatermark', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shouldRender = !isPro and handleUpgrade navigates to /billing?tab=plans', () => {
    // Free 플랜 → shouldRender = true
    mockIsPro.mockReturnValue(false);
    const { result: free } = renderHook(() => useCanvasWatermark());
    expect(free.current.shouldRender).toBe(true);

    act(() => free.current.handleUpgrade());
    expect(mockNavigate).toHaveBeenCalledWith('/billing?tab=plans');

    // Pro 플랜 → shouldRender = false
    mockIsPro.mockReturnValue(true);
    const { result: pro } = renderHook(() => useCanvasWatermark());
    expect(pro.current.shouldRender).toBe(false);
  });
});
