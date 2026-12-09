/**
 * useCanvasGestures — 단위 테스트
 *
 * ## 커버리지 매트릭스
 * | 테스트 시나리오                     | 관련 버그 ID           |
 * |-------------------------------------|------------------------|
 * | reactFlowDisabledProps.panOnDrag=false  | TOUCH-001              |
 * | zoomOnPinch 미포함 (기본값 true 유지)   | FE-CTRL-WHEEL-001 ★    |
 * | zoomOnScroll 미포함                     | (휠 줌 정상)           |
 * | 마우스 중간 버튼 드래그 → 팬           | FE-DESKTOP-PAN-001     |
 * | 마우스 좌클릭 → pan 없음 (lasso 위임)  | (selectionOnDrag)      |
 * | 2손가락 터치 이동 → 팬                | FE-MOBILE-TOUCH-002    |
 * | 2손가락 핀치 벌리기 → 줌 인           | FE-MOBILE-TOUCH-002    |
 * | 2손가락 핀치 오므리기 → 줌 아웃       | FE-MOBILE-TOUCH-002    |
 * | 1손가락 터치 → pan/zoom 없음           | UX-001                 |
 * | onTwoFingerStart 콜백 호출 타이밍     | FE-MOBILE-TOUCH-TIMING-001 |
 * | 줌 clamp (minZoom/maxZoom)            | (범위 제한)            |
 * | touchEnd 후 pan 중단                  | (상태 초기화)          |
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { useCanvasGestures } from '../useCanvasGestures';
import type { Viewport } from '@xyflow/react';

// jsdom does not implement document.elementFromPoint — mock it to return
// a plain element (not inside a node or scrollable area)
beforeEach(() => {
  const fakeElement = document.createElement('div');
  document.elementFromPoint = vi.fn().mockReturnValue(fakeElement);
});

// ── 헬퍼: React 합성 이벤트 생성 ──────────────────────────────────────────

interface TouchPoint {
  clientX: number;
  clientY: number;
}

/** 지정한 터치 포인트를 포함하는 React.TouchEvent mock 생성 */
function createTouchEvent(points: TouchPoint[]): React.TouchEvent {
  const touchList = {
    length: points.length,
    item: (i: number) => (points[i] ? { clientX: points[i]!.clientX, clientY: points[i]!.clientY } : null),
  };
  return {
    touches: touchList,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.TouchEvent;
}

/** React.MouseEvent mock 생성
 * @param button 0=왼쪽, 1=중간, 2=오른쪽
 * @param buttons bitmask: 1=왼쪽, 4=중간, 2=오른쪽 (버튼 누름 상태)
 */
function createMouseEvent(
  button: number,
  clientX: number,
  clientY: number,
  buttons?: number,
): React.MouseEvent {
  return {
    button,
    buttons: buttons !== undefined ? buttons : button === 1 ? 4 : 0,
    clientX,
    clientY,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.MouseEvent;
}

// ── 기본 fixture ─────────────────────────────────────────────────────────

const DEFAULT_VIEWPORT: Viewport = { x: 100, y: 200, zoom: 1.5 };

function makeHookProps(override?: Partial<{ x: number; y: number; zoom: number }>) {
  const vp = { ...DEFAULT_VIEWPORT, ...override };
  const getViewport = vi.fn<[], Viewport>().mockReturnValue(vp);
  const setViewport = vi.fn<[Viewport], void>();
  return { getViewport, setViewport, vp };
}

// ──────────────────────────────────────────────────────────────────────────
// 1. reactFlowDisabledProps — xyflow prop 구성 검증
// ──────────────────────────────────────────────────────────────────────────

describe('reactFlowDisabledProps', () => {
  it('panOnDrag 는 false (selectionOnDrag lasso 활성화 조건)', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );
    expect(result.current.reactFlowDisabledProps.panOnDrag).toBe(false);
  });

  it('zoomOnPinch 를 포함하지 않음 (xyflow 기본값 true 유지 → Ctrl+wheel 정상) — FE-CTRL-WHEEL-001', () => {
    /**
     * xyflow createFilter (line ~2821):
     *   pinchZoom = zoomOnPinch && event.ctrlKey
     *   → zoomOnPinch=false 이면 Ctrl+wheel 차단
     *   → zoomOnPinch 미전달 시 xyflow 기본값(true) 적용 → Ctrl+wheel 정상 작동
     */
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );
    expect('zoomOnPinch' in result.current.reactFlowDisabledProps).toBe(false);
  });

  it('zoomOnScroll 를 포함하지 않음 (마우스 휠 줌 xyflow 기본 처리)', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );
    expect('zoomOnScroll' in result.current.reactFlowDisabledProps).toBe(false);
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 2. 마우스 중간 버튼 팬 (FE-DESKTOP-PAN-001)
// ──────────────────────────────────────────────────────────────────────────

describe('마우스 중간 버튼 팬', () => {
  it('mousedown(button=1) 시 getViewport 로 viewport 스냅샷 저장', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onMouseDown(createMouseEvent(1, 50, 60));
    });

    expect(getViewport).toHaveBeenCalled();
  });

  it('mousemove 에서 올바른 delta 로 setViewport 호출', () => {
    const { getViewport, setViewport, vp } = makeHookProps({ x: 100, y: 200, zoom: 1.5 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      // 시작점 (50, 60), 뷰포트 스냅샷 저장
      result.current.handlers.onMouseDown(createMouseEvent(1, 50, 60));
      // (80, 70)으로 이동 → delta (+30, +10)
      result.current.handlers.onMouseMove(createMouseEvent(0, 80, 70, 4)); // buttons=4: 중간 버튼 홀드
    });

    expect(setViewport).toHaveBeenCalledWith({
      x: vp.x + 30,   // 100 + 30 = 130
      y: vp.y + 10,   // 200 + 10 = 210
      zoom: vp.zoom,  // 1.5 유지
    });
  });

  it('왼쪽/오른쪽 버튼(buttons=0) mousemove 에서는 setViewport 호출 안 함', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      // 중간 버튼 누르지 않고 바로 move
      result.current.handlers.onMouseMove(createMouseEvent(0, 80, 70, 0));
    });

    expect(setViewport).not.toHaveBeenCalled();
  });

  it('mouseup(button=1) 후 mousemove 에서는 팬 중단 (상태 초기화)', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onMouseDown(createMouseEvent(1, 50, 60));
      result.current.handlers.onMouseUp(createMouseEvent(1, 80, 70));
      setViewport.mockClear(); // mouseup 이전 호출 초기화
      // mouseup 이후 move — 팬 중단
      result.current.handlers.onMouseMove(createMouseEvent(0, 100, 100, 4));
    });

    expect(setViewport).not.toHaveBeenCalled();
  });

  it('마우스 왼쪽 클릭(button=0) 은 pan 트리거 안 함 — lasso 는 xyflow selectionOnDrag 에 위임', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onMouseDown(createMouseEvent(0, 50, 60));
      result.current.handlers.onMouseMove(createMouseEvent(0, 100, 100, 1)); // buttons=1: 왼쪽 홀드
    });

    // 왼쪽 드래그는 이 훅에서 처리 안 함
    expect(setViewport).not.toHaveBeenCalled();
    // getViewport도 호출 안 함 (스냅샷 저장 안 함)
    expect(getViewport).not.toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 3. 1손가락 터치 — pointer 모드: pan / select 모드: lasso 위임
// ──────────────────────────────────────────────────────────────────────────

describe('1손가락 터치 pointer 모드 — pan (UX-TOOL-MODE-001)', () => {
  it('pointer 모드: touchStart 시 getViewport 스냅샷 저장', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 50, clientY: 50 }]));
    });

    expect(getViewport).toHaveBeenCalledTimes(1);
  });

  it('pointer 모드: touchMove 시 delta 만큼 setViewport 호출', () => {
    const { getViewport, setViewport, vp } = makeHookProps({ x: 100, y: 200, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 50, clientY: 50 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 80, clientY: 70 }]));
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ x: vp.x + 30, y: vp.y + 20, zoom: vp.zoom }),
    );
  });
});

describe('1손가락 터치 select 모드 — lasso 위임', () => {
  it('select 모드: touchStart 시 getViewport 호출 안 함', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'select' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 50, clientY: 50 }]));
    });

    expect(getViewport).not.toHaveBeenCalled();
  });

  it('select 모드: touchMove 시 setViewport 호출 안 함', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'select' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 50, clientY: 50 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 100, clientY: 100 }]));
    });

    expect(setViewport).not.toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 4. 2손가락 터치 팬 (FE-MOBILE-TOUCH-002)
// ──────────────────────────────────────────────────────────────────────────

describe('2손가락 터치 팬', () => {
  it('두 손가락 이동 시 midpoint delta 만큼 viewport 이동', () => {
    // 시작: (50,50)와 (100,100) → midpoint (75,75)
    // 이동: (75,75)와 (125,125) → midpoint (100,100) → delta (+25,+25)
    const { getViewport, setViewport, vp } = makeHookProps({ x: 100, y: 200, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 50, clientY: 50 }, { clientX: 100, clientY: 100 }]),
      );
    });

    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 75, clientY: 75 }, { clientX: 125, clientY: 125 }]),
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({
        x: vp.x + 25, // 100 + 25 = 125
        y: vp.y + 25, // 200 + 25 = 225
      }),
    );
  });

  it('두 손가락이 움직이지 않으면 viewport 위치 변경 없음 (같은 midpoint)', () => {
    const { getViewport, setViewport, vp } = makeHookProps({ x: 0, y: 0, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });
    act(() => {
      // 같은 위치 touchMove
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ x: vp.x, y: vp.y }),
    );
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 5. 2손가락 핀치 줌 (FE-MOBILE-TOUCH-002)
// ──────────────────────────────────────────────────────────────────────────

describe('2손가락 핀치 줌', () => {
  it('손가락 간격 2배 → zoom 2배 (줌 인)', () => {
    // 시작: (0,0)와 (100,0) → dist=100
    // 이동: (-50,0)와 (150,0) → dist=200 → scaleRatio=2
    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });
    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: -50, clientY: 0 }, { clientX: 150, clientY: 0 }]),
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 2 }),
    );
  });

  it('손가락 간격 절반 → zoom 절반 (줌 아웃)', () => {
    // 시작: (0,0)와 (100,0) → dist=100, startZoom=2
    // 이동: (25,0)와 (75,0) → dist=50 → scaleRatio=0.5 → newZoom=1
    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 2 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });
    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 25, clientY: 0 }, { clientX: 75, clientY: 0 }]),
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 1 }),
    );
  });

  it('팬과 줌 동시 — midpoint 기준 줌 보정 적용', () => {
    // 시작: (0,0)와 (100,0) → midX=50, midY=0, dist=100, viewport={x:0,y:0,zoom:1}
    // 이동: (10,50)와 (90,50) → newMidX=50, newMidY=50, dist=80 → scaleRatio=0.8, newZoom=0.8
    //
    // BUG-PINCH-ORIGIN-001 수정 후 공식:
    //   x = newMidX - (midX - startVX) * (newZoom / startZoom)
    //     = 50 - (50 - 0) * (0.8 / 1) = 50 - 40 = 10
    //   y = newMidY - (midY - startVY) * (newZoom / startZoom)
    //     = 50 - (0 - 0) * 0.8 = 50
    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });
    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 10, clientY: 50 }, { clientX: 90, clientY: 50 }]),
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({
        x: 10,  // midpoint 기준 줌 보정: 50 - 50*0.8 = 10
        y: 50,  // midY: 0 → 50, 줌 보정 없음 (startVY=midY=0)
        zoom: expect.closeTo(0.8, 5),
      }),
    );
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 6. 줌 clamp (minZoom / maxZoom)
// ──────────────────────────────────────────────────────────────────────────

describe('줌 clamp', () => {
  it('maxZoom 초과 시 maxZoom 으로 클램프', () => {
    // startZoom=2, 손가락 10배 벌림 → newZoom=20 → maxZoom=4 로 클램프
    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 2 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, maxZoom: 4 }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 45, clientY: 0 }, { clientX: 55, clientY: 0 }]), // dist=10
      );
    });
    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]), // dist=100, ratio=10
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 4 }),
    );
  });

  it('minZoom 미만 시 minZoom 으로 클램프', () => {
    // startZoom=0.15, 손가락 1/10으로 오므림 → newZoom=0.015 → minZoom=0.1 로 클램프
    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 0.15 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, minZoom: 0.1 }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]), // dist=100
      );
    });
    act(() => {
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 45, clientY: 0 }, { clientX: 55, clientY: 0 }]), // dist=10, ratio=0.1
      );
    });

    expect(setViewport).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 0.1 }),
    );
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 7. onTwoFingerStart 콜백 (FE-MOBILE-TOUCH-TIMING-001)
// ──────────────────────────────────────────────────────────────────────────

describe('onTwoFingerStart 콜백', () => {
  it('2손가락 touchStart 시 onTwoFingerStart 호출', () => {
    const onTwoFingerStart = vi.fn();
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, onTwoFingerStart }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });

    expect(onTwoFingerStart).toHaveBeenCalledTimes(1);
  });

  it('1손가락 touchStart 에서는 onTwoFingerStart 호출 안 함', () => {
    const onTwoFingerStart = vi.fn();
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, onTwoFingerStart }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 50, clientY: 50 }]),
      );
    });

    expect(onTwoFingerStart).not.toHaveBeenCalled();
  });

  it('3손가락 이상도 onTwoFingerStart 호출 (>= 2 조건 충족)', () => {
    const onTwoFingerStart = vi.fn();
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, onTwoFingerStart }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([
          { clientX: 0, clientY: 0 },
          { clientX: 100, clientY: 0 },
          { clientX: 50, clientY: 100 },
        ]),
      );
    });

    expect(onTwoFingerStart).toHaveBeenCalledTimes(1);
  });

  it('2손가락 후 1손가락으로 줄면 다음 2손가락 touchStart 에서 다시 호출', () => {
    const onTwoFingerStart = vi.fn();
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, onTwoFingerStart }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });
    act(() => {
      // 손가락 1개로 줄어듦 → twoFingerRef 초기화
      result.current.handlers.onTouchEnd(createTouchEvent([{ clientX: 0, clientY: 0 }]));
      // 다시 1손가락 touchStart
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 0, clientY: 0 }]));
    });
    act(() => {
      // 다시 2손가락
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });

    expect(onTwoFingerStart).toHaveBeenCalledTimes(2);
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 7.5 isTouchOnScrollable — 하단바 스크롤 시 캔버스 팬 차단 (#161)
// ──────────────────────────────────────────────────────────────────────────

describe('isTouchOnScrollable — 하단바 스크롤 버그 (#161)', () => {
  it('data-scrollable 속성이 있는 요소 터치 시 팬 차단', () => {
    // MobileNodeBar처럼 data-scrollable 속성이 있는 요소
    const scrollableEl = document.createElement('div');
    scrollableEl.setAttribute('data-scrollable', '');
    const child = document.createElement('button');
    scrollableEl.appendChild(child);
    document.body.appendChild(scrollableEl);
    document.elementFromPoint = vi.fn().mockReturnValue(child);

    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 100, clientY: 500 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 150, clientY: 500 }]));
    });

    // 스크롤 가능 영역 → 팬 차단, 내부 스크롤에 위임
    expect(setViewport).not.toHaveBeenCalled();

    document.body.removeChild(scrollableEl);
  });

  it('overflow-x: auto인 .nodrag 요소 터치 시 팬 차단', () => {
    const nodragEl = document.createElement('div');
    nodragEl.classList.add('nodrag');
    nodragEl.style.overflowX = 'auto';
    const child = document.createElement('span');
    nodragEl.appendChild(child);
    document.body.appendChild(nodragEl);
    document.elementFromPoint = vi.fn().mockReturnValue(child);

    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 100, clientY: 500 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 150, clientY: 500 }]));
    });

    expect(setViewport).not.toHaveBeenCalled();

    document.body.removeChild(nodragEl);
  });

  it('overflow-x: scroll인 .nodrag 요소 터치 시 팬 차단', () => {
    const nodragEl = document.createElement('div');
    nodragEl.classList.add('nodrag');
    nodragEl.style.overflowX = 'scroll';
    const child = document.createElement('span');
    nodragEl.appendChild(child);
    document.body.appendChild(nodragEl);
    document.elementFromPoint = vi.fn().mockReturnValue(child);

    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 100, clientY: 500 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 150, clientY: 500 }]));
    });

    expect(setViewport).not.toHaveBeenCalled();

    document.body.removeChild(nodragEl);
  });

  it('.nodrag 없고 data-scrollable 없으면 정상 팬', () => {
    const plainEl = document.createElement('div');
    document.body.appendChild(plainEl);
    document.elementFromPoint = vi.fn().mockReturnValue(plainEl);

    const { getViewport, setViewport } = makeHookProps({ x: 0, y: 0, zoom: 1 });
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport, toolMode: 'pointer' }),
    );

    act(() => {
      result.current.handlers.onTouchStart(createTouchEvent([{ clientX: 100, clientY: 100 }]));
      result.current.handlers.onTouchMove(createTouchEvent([{ clientX: 150, clientY: 100 }]));
    });

    expect(setViewport).toHaveBeenCalled();

    document.body.removeChild(plainEl);
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 8. touchEnd — 상태 초기화 및 후속 touchMove 무효화
// ──────────────────────────────────────────────────────────────────────────

describe('touchEnd 상태 초기화', () => {
  it('touchEnd(touches<2) 후 touchMove 에서 setViewport 호출 안 함', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      // 2손가락 시작
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
      // 손가락 1개 뗌
      result.current.handlers.onTouchEnd(createTouchEvent([{ clientX: 0, clientY: 0 }]));
      setViewport.mockClear();
      // 이후 touchMove — 무효화
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
    });

    expect(setViewport).not.toHaveBeenCalled();
  });

  it('두 손가락 모두 뗀 후 touchMove 에서 setViewport 호출 안 함', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    act(() => {
      result.current.handlers.onTouchStart(
        createTouchEvent([{ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 0 }]),
      );
      result.current.handlers.onTouchEnd(createTouchEvent([])); // touches=0
      setViewport.mockClear();
      result.current.handlers.onTouchMove(
        createTouchEvent([{ clientX: 50, clientY: 50 }, { clientX: 150, clientY: 0 }]),
      );
    });

    expect(setViewport).not.toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────────────────────────────────
// 9. handlers 반환 구조 검증
// ──────────────────────────────────────────────────────────────────────────

describe('handlers 반환 구조', () => {
  it('모든 핸들러 함수가 반환됨', () => {
    const { getViewport, setViewport } = makeHookProps();
    const { result } = renderHook(() =>
      useCanvasGestures({ getViewport, setViewport }),
    );

    const { handlers } = result.current;
    expect(typeof handlers.onMouseDown).toBe('function');
    expect(typeof handlers.onMouseMove).toBe('function');
    expect(typeof handlers.onMouseUp).toBe('function');
    expect(typeof handlers.onTouchStart).toBe('function');
    expect(typeof handlers.onTouchMove).toBe('function');
    expect(typeof handlers.onTouchEnd).toBe('function');
  });

  it('options 미전달 시 기본 minZoom/maxZoom 적용 (오류 없이 초기화)', () => {
    const { getViewport, setViewport } = makeHookProps({ zoom: 2 });
    expect(() => {
      renderHook(() => useCanvasGestures({ getViewport, setViewport }));
    }).not.toThrow();
  });
});
