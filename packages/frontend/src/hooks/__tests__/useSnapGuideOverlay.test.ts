/**
 * useSnapGuideOverlay Unit Tests — #1260, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. guides=[] → visible=false, lines=[]
 * 2. guides 있으면 visible=true
 * 3. vertical guide → x1/x2 동일, y1≠y2
 * 4. horizontal guide → y1/y2 동일, x1≠x2
 * 5. stroke 색상 — center vs edge
 * 6. strokeDasharray — center='4 3', edge='none'
 * 7. 뷰포트 변환 — zoom·position + offset 반영
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { GuideLine } from '../useSnapGuide';

// ── useViewport mock ──────────────────────────────────────────────────────────

vi.mock('@xyflow/react', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('@xyflow/react')>();
  return {
    ...actual,
    useViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })),
  };
});

import { useSnapGuideOverlay } from '../useSnapGuideOverlay';
import { useViewport } from '@xyflow/react';

// ── helpers ───────────────────────────────────────────────────────────────────

function vGuide(overrides: Partial<GuideLine> = {}): GuideLine {
  return { orientation: 'vertical', position: 100, start: 0, end: 200, type: 'edge', ...overrides };
}
function hGuide(overrides: Partial<GuideLine> = {}): GuideLine {
  return { orientation: 'horizontal', position: 50, start: 0, end: 300, type: 'center', ...overrides };
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe('useSnapGuideOverlay', () => {
  it('guides=[] → visible=false, lines=[]', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([]));
    expect(result.current.visible).toBe(false);
    expect(result.current.lines).toHaveLength(0);
  });

  it('guides 있으면 visible=true', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([vGuide()]));
    expect(result.current.visible).toBe(true);
  });

  it('vertical guide → x1===x2, y1≠y2', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([vGuide({ position: 100, start: 10, end: 200 })]));
    const [line] = result.current.lines;
    expect(line.x1).toBe(line.x2);
    expect(line.y1).not.toBe(line.y2);
  });

  it('horizontal guide → y1===y2, x1≠x2', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([hGuide({ position: 50, start: 0, end: 300 })]));
    const [line] = result.current.lines;
    expect(line.y1).toBe(line.y2);
    expect(line.x1).not.toBe(line.x2);
  });

  it('center guide → stroke=var(--snap-guide-center), dasharray="4 3"', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([hGuide({ type: 'center' })]));
    const [line] = result.current.lines;
    expect(line.stroke).toBe('var(--snap-guide-center)');
    expect(line.strokeDasharray).toBe('4 3');
  });

  it('edge guide → stroke=var(--snap-guide-edge), dasharray="none"', () => {
    const { result } = renderHook(() => useSnapGuideOverlay([vGuide({ type: 'edge' })]));
    const [line] = result.current.lines;
    expect(line.stroke).toBe('var(--snap-guide-edge)');
    expect(line.strokeDasharray).toBe('none');
  });

  it('뷰포트 변환 반영 — zoom=2, offset(10,20)', () => {
    vi.mocked(useViewport).mockReturnValue({ x: 10, y: 20, zoom: 2 });
    // vertical: position=100, start=5, end=50
    const { result } = renderHook(() =>
      useSnapGuideOverlay([vGuide({ position: 100, start: 5, end: 50 })]),
    );
    const [line] = result.current.lines;
    expect(line.x1).toBe(100 * 2 + 10); // 210
    expect(line.y1).toBe(5 * 2 + 20);   // 30
    expect(line.y2).toBe(50 * 2 + 20);  // 120
  });
});
