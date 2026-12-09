/**
 * useZoomControls Unit Tests — #1255, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. zoomPercentage = round(transform[2] * 100), 100% 기준값
 * 2. canZoomOut / canZoomIn 경계 — 10% / 400%
 * 3. handleZoomIn / handleZoomOut — duration:200 옵션 전달
 * 4. handleFitView — onFitView 미제공시 fitView({padding:0.2,duration:300}) 호출
 * 5. handleFitView — onFitView 제공시 prop 콜백만 호출(fitView 호출 안 함)
 * 6. handleResetZoom — getViewport 결과의 zoom만 1로 덮어쓰며 setViewport 호출
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type * as ReactI18nextModule from 'react-i18next';

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18nextModule>();
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key }),
  };
});

const mockZoomIn = vi.fn();
const mockZoomOut = vi.fn();
const mockFitView = vi.fn();
const mockSetViewport = vi.fn();
const mockGetViewport = vi.fn(() => ({ x: 50, y: 60, zoom: 0.5 }));
let mockTransform: [number, number, number] = [0, 0, 1];

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({
    zoomIn: mockZoomIn,
    zoomOut: mockZoomOut,
    fitView: mockFitView,
    setViewport: mockSetViewport,
    getViewport: mockGetViewport,
  }),
  // Selector receives the store-shaped state. We expose `transform` only.
  useStore: (selector: (state: { transform: [number, number, number] }) => unknown) =>
    selector({ transform: mockTransform }),
}));

import { useZoomControls } from '../useZoomControls';

describe('useZoomControls', () => {
  beforeEach(() => {
    mockZoomIn.mockClear();
    mockZoomOut.mockClear();
    mockFitView.mockClear();
    mockSetViewport.mockClear();
    mockGetViewport.mockClear();
    mockTransform = [0, 0, 1];
  });

  it('derives zoomPercentage and triggers viewport actions with original durations', () => {
    // 1. Default zoom = 1.0 → 100%
    {
      const { result } = renderHook(() => useZoomControls());
      expect(result.current.zoomPercentage).toBe(100);
      expect(result.current.canZoomOut).toBe(true);
      expect(result.current.canZoomIn).toBe(true);

      // 3. Zoom in/out delegate with duration:200
      act(() => result.current.handleZoomIn());
      expect(mockZoomIn).toHaveBeenCalledWith({ duration: 200 });

      act(() => result.current.handleZoomOut());
      expect(mockZoomOut).toHaveBeenCalledWith({ duration: 200 });

      // 4. handleFitView (no override) → fitView({padding:0.2,duration:300})
      act(() => result.current.handleFitView());
      expect(mockFitView).toHaveBeenCalledWith({ padding: 0.2, duration: 300 });

      // 6. handleResetZoom → setViewport(getViewport with zoom:1, {duration:200})
      act(() => result.current.handleResetZoom());
      expect(mockGetViewport).toHaveBeenCalled();
      expect(mockSetViewport).toHaveBeenCalledWith(
        { x: 50, y: 60, zoom: 1 },
        { duration: 200 },
      );
    }

    // 2. Boundary at 10% → canZoomOut=false; 400% → canZoomIn=false
    mockTransform = [0, 0, 0.1];
    {
      const { result } = renderHook(() => useZoomControls());
      expect(result.current.zoomPercentage).toBe(10);
      expect(result.current.canZoomOut).toBe(false);
      expect(result.current.canZoomIn).toBe(true);
    }
    mockTransform = [0, 0, 4];
    {
      const { result } = renderHook(() => useZoomControls());
      expect(result.current.zoomPercentage).toBe(400);
      expect(result.current.canZoomOut).toBe(true);
      expect(result.current.canZoomIn).toBe(false);
    }

    // 5. handleFitView with onFitView prop → only the prop callback fires
    mockTransform = [0, 0, 1];
    mockFitView.mockClear();
    const onFitView = vi.fn();
    {
      const { result } = renderHook(() => useZoomControls({ onFitView }));
      act(() => result.current.handleFitView());
      expect(onFitView).toHaveBeenCalledTimes(1);
      expect(mockFitView).not.toHaveBeenCalled();
    }
  });
});
