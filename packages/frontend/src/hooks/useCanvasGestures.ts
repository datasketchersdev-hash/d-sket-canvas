/**
 * useCanvasGestures — 캔버스 입력 제스처 통합 훅
 *
 * ## 설계 배경
 * xyflow의 panOnDrag prop은 마우스/터치 이벤트를 동일 코드패스로 처리하여
 * 싱글터치 팬 차단 시 멀티터치 팬/줌도 함께 차단되는 구조적 한계가 있음.
 * → panOnDrag/zoomOnPinch/zoomOnScroll을 전부 false로 끄고,
 *   wrapper 레벨에서 모든 입력을 직접 처리하는 방식으로 전환.
 *
 * ## 인터랙션 모델 (v2 — Smart Intent Detection)
 *
 * ### 데스크탑
 * | 입력                      | 동작                             |
 * |---------------------------|----------------------------------|
 * | 좌클릭 드래그 (빈 공간)   | lasso 선택                       |
 * | 좌클릭 드래그 (노드)      | 노드 이동 (xyflow 처리)         |
 * | 중간 버튼 드래그           | 캔버스 팬                        |
 * | Space + 좌클릭 드래그      | 캔버스 팬 (Figma 스타일)         |
 * | 휠                         | 줌 (zoomOnScroll 유지)           |
 *
 * ### 모바일
 * | 입력                      | 동작                             |
 * |---------------------------|----------------------------------|
 * | 1손가락 드래그 (빈 공간)  | 캔버스 팬                        |
 * | 1손가락 드래그 (노드)     | 노드 이동 (xyflow 처리)         |
 * | 1손가락 탭 (노드)         | 노드 선택 (xyflow 처리)         |
 * | 2손가락 드래그             | 캔버스 팬                        |
 * | 2손가락 핀치               | 줌 인/아웃                       |
 *
 * ## 이벤트 phase 전략
 * - onTouchStart → onTouchStartCapture (xyflow onPointerDown보다 먼저)
 * - onTouchMove  → onTouchMoveCapture  (ReactFlow pane이 bubble phase 소비)
 * - two-finger: stopPropagation → xyflow에 전달 안 함 → 직접 pan+zoom
 * - single-finger on empty space: stopPropagation → pan 처리
 * - single-finger on node: no intercept → xyflow가 노드 드래그 처리
 */

import { useRef, useCallback, useEffect } from 'react';
import type { Viewport } from '@xyflow/react';

export type ToolMode = 'pointer' | 'select';

interface UseCanvasGesturesOptions {
  getViewport: () => Viewport;
  setViewport: (viewport: Viewport) => void;
  /** 두 손가락 제스처 시작 시 호출 — lasso selection 강제 취소용 */
  onTwoFingerStart?: () => void;
  /** 현재 도구 모드 — pointer: 싱글터치=pan, select: 싱글터치=lasso */
  toolMode?: ToolMode;
  minZoom?: number;
  maxZoom?: number;
}

interface UseCanvasGesturesResult {
  handlers: {
    onMouseDown: (e: React.MouseEvent) => void;
    onMouseMove: (e: React.MouseEvent) => void;
    onMouseUp: (e: React.MouseEvent) => void;
    /** ⚠️ onTouchStartCapture로 바인딩 */
    onTouchStart: (e: React.TouchEvent) => void;
    /** ⚠️ onTouchMoveCapture로 바인딩 */
    onTouchMove: (e: React.TouchEvent) => void;
    onTouchEnd: (e: React.TouchEvent) => void;
  };
  reactFlowDisabledProps: {
    panOnDrag: false;
  };
  /**
   * 진행 중인 싱글터치 팬을 강제로 취소합니다.
   * 길게 누르기 성공 시 팬이 시작되지 않도록 호출하세요.
   */
  cancelSinglePan: () => void;
}

/** 터치 대상이 노드 위인지 확인 */
function isTouchOnNode(e: React.TouchEvent): boolean {
  const touch = e.touches.item(0);
  if (!touch) return false;
  const elem = document.elementFromPoint(touch.clientX, touch.clientY);
  return elem?.closest('.react-flow__node') !== null;
}

/** 터치 대상이 스크롤 가능한 요소 내부인지 확인 */
function isTouchOnScrollable(e: React.TouchEvent): boolean {
  const touch = e.touches.item(0);
  if (!touch) return false;
  const elem = document.elementFromPoint(touch.clientX, touch.clientY);
  if (!elem) return false;
  // data-scrollable 속성이 있거나, overflow가 scroll/auto인 요소
  if (elem.closest('[data-scrollable]')) return true;
  const scrollable = elem.closest('.nodrag');
  if (scrollable) {
    const style = window.getComputedStyle(scrollable);
    if (style.overflowY === 'scroll' || style.overflowY === 'auto') return true;
    if (style.overflowX === 'scroll' || style.overflowX === 'auto') return true;
  }
  return false;
}

export function useCanvasGestures({
  getViewport,
  setViewport,
  onTwoFingerStart,
  toolMode = 'pointer',
  minZoom = 0.1,
  maxZoom = 4,
}: UseCanvasGesturesOptions): UseCanvasGesturesResult {
  // ── 마우스 중간 버튼 팬 ─────────────────────────────────────────
  const middlePanRef = useRef<{
    startX: number;
    startY: number;
    startVX: number;
    startVY: number;
    zoom: number;
  } | null>(null);

  // ── Space + 좌클릭 팬 (Figma 스타일) ────────────────────────────
  const spaceHeldRef = useRef(false);
  const spacePanRef = useRef<{
    startX: number;
    startY: number;
    startVX: number;
    startVY: number;
    zoom: number;
  } | null>(null);

  // ── 두 손가락 터치 팬 + 핀치 줌 ────────────────────────────────
  const twoFingerRef = useRef<{
    midX: number;
    midY: number;
    startVX: number;
    startVY: number;
    startZoom: number;
    startDist: number;
  } | null>(null);

  // ── 싱글 터치 팬 ────────────────────────────────────────────────
  const singlePanRef = useRef<{
    startX: number;
    startY: number;
    startVX: number;
    startVY: number;
    zoom: number;
  } | null>(null);

  // toolMode ref: callback 내에서 최신값 읽기
  const toolModeRef = useRef<ToolMode>(toolMode);
  toolModeRef.current = toolMode;

  // ── Space 키 감지 (데스크탑 팬용) ───────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        // 텍스트 입력 중이면 무시
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
        spaceHeldRef.current = true;
        // 커서를 grab으로 변경
        document.body.style.cursor = 'grab';
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        spacePanRef.current = null;
        document.body.style.cursor = '';
      }
    };
    // 포커스 잃으면 Space 해제
    const onBlur = () => {
      spaceHeldRef.current = false;
      spacePanRef.current = null;
      document.body.style.cursor = '';
    };
    // #1092: canvas 밖 mouseup — React onMouseUp 이벤트로 처리되지 않는 경우 커버
    const onDocumentMouseUp = (e: MouseEvent) => {
      if (e.button === 0 && spacePanRef.current) {
        spacePanRef.current = null;
        document.body.style.cursor = spaceHeldRef.current ? 'grab' : '';
      }
    };
    // #1092: 탭 전환 중 Space 해제 누락 방지
    const onVisibilityChange = () => {
      if (document.hidden) {
        spaceHeldRef.current = false;
        spacePanRef.current = null;
        document.body.style.cursor = '';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mouseup', onDocumentMouseUp);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('mouseup', onDocumentMouseUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      // 언마운트 시 Space 상태 및 커서 초기화
      spaceHeldRef.current = false;
      spacePanRef.current = null;
      document.body.style.cursor = '';
    };
  }, []);

  // ── 마우스 이벤트 핸들러 ────────────────────────────────────────

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      // Space + 좌클릭 = 팬
      if (e.button === 0 && spaceHeldRef.current) {
        const vp = getViewport();
        spacePanRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          startVX: vp.x,
          startVY: vp.y,
          zoom: vp.zoom,
        };
        document.body.style.cursor = 'grabbing';
        e.preventDefault();
        e.stopPropagation(); // lasso 방지
        return;
      }
      // 중간 버튼 = 팬
      if (e.button === 1) {
        const vp = getViewport();
        middlePanRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          startVX: vp.x,
          startVY: vp.y,
          zoom: vp.zoom,
        };
        e.preventDefault();
      }
    },
    [getViewport]
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent) => {
      // Space 팬
      if (spacePanRef.current) {
        const { startX, startY, startVX, startVY, zoom } = spacePanRef.current;
        setViewport({ x: startVX + (e.clientX - startX), y: startVY + (e.clientY - startY), zoom });
        return;
      }
      // 중간 버튼 팬
      if (!middlePanRef.current) return;
      if (!(e.buttons & 4)) {
        middlePanRef.current = null;
        return;
      }
      const { startX, startY, startVX, startVY, zoom } = middlePanRef.current;
      setViewport({ x: startVX + (e.clientX - startX), y: startVY + (e.clientY - startY), zoom });
    },
    [setViewport]
  );

  const onMouseUp = useCallback((e: React.MouseEvent) => {
    if (e.button === 1) middlePanRef.current = null;
    if (e.button === 0 && spacePanRef.current) {
      spacePanRef.current = null;
      document.body.style.cursor = spaceHeldRef.current ? 'grab' : '';
    }
  }, []);

  // ── 터치 이벤트 핸들러 ─────────────────────────────────────────

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length >= 2) {
        // ── 두 손가락: pan + pinch zoom 준비 ──
        const t0 = e.touches.item(0)!;
        const t1 = e.touches.item(1)!;
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const vp = getViewport();
        twoFingerRef.current = {
          midX,
          midY,
          startVX: vp.x,
          startVY: vp.y,
          startZoom: vp.zoom,
          startDist: dist,
        };
        singlePanRef.current = null;
        onTwoFingerStart?.();
      } else if (e.touches.length === 1) {
        // ── 싱글 터치: Smart Intent Detection ──
        // 스크롤 가능한 요소 내부 → 팬 차단, 내부 스크롤에 위임
        if (isTouchOnScrollable(e)) {
          singlePanRef.current = null;
          twoFingerRef.current = null;
          return;
        }

        // 노드 위 터치 → xyflow에 위임 (노드 선택/드래그)
        if (isTouchOnNode(e)) {
          singlePanRef.current = null;
          twoFingerRef.current = null;
          return;
        }

        // 빈 공간 터치 → pointer 모드: 팬, select 모드: lasso (xyflow)
        if (toolModeRef.current === 'pointer') {
          const t = e.touches.item(0)!;
          const vp = getViewport();
          singlePanRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            startVX: vp.x,
            startVY: vp.y,
            zoom: vp.zoom,
          };
          twoFingerRef.current = null;
        } else {
          // select 모드: xyflow가 lasso 처리
          singlePanRef.current = null;
          twoFingerRef.current = null;
        }
      }
    },
    [getViewport, onTwoFingerStart]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length >= 2 && twoFingerRef.current) {
        // ── 두 손가락: pan + pinch zoom ──
        e.stopPropagation();
        const t0 = e.touches.item(0)!;
        const t1 = e.touches.item(1)!;
        const newMidX = (t0.clientX + t1.clientX) / 2;
        const newMidY = (t0.clientY + t1.clientY) / 2;
        const newDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const { midX, midY, startVX, startVY, startZoom, startDist } = twoFingerRef.current;
        const scaleRatio = newDist / startDist;
        const newZoom = Math.min(maxZoom, Math.max(minZoom, startZoom * scaleRatio));
        setViewport({
          x: newMidX - (midX - startVX) * (newZoom / startZoom),
          y: newMidY - (midY - startVY) * (newZoom / startZoom),
          zoom: newZoom,
        });
      } else if (e.touches.length === 1 && singlePanRef.current) {
        // ── 싱글 터치 빈 공간: pan ──
        e.stopPropagation();
        const t = e.touches.item(0)!;
        const { startX, startY, startVX, startVY, zoom } = singlePanRef.current;
        setViewport({
          x: startVX + (t.clientX - startX),
          y: startVY + (t.clientY - startY),
          zoom,
        });
      }
      // 노드 위 터치는 singlePanRef === null → stopPropagation 안 함 → xyflow가 노드 드래그 처리
    },
    [setViewport, minZoom, maxZoom]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length < 2) {
        twoFingerRef.current = null;
      }

      // 핀치→싱글 전환: 남은 손가락으로 팬 자동 시작
      if (e.touches.length === 1 && !singlePanRef.current && toolModeRef.current === 'pointer') {
        const t = e.touches.item(0)!;
        // 남은 손가락이 노드 위가 아닌 경우에만
        const elem = document.elementFromPoint(t.clientX, t.clientY);
        if (!elem?.closest('.react-flow__node')) {
          const vp = getViewport();
          singlePanRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            startVX: vp.x,
            startVY: vp.y,
            zoom: vp.zoom,
          };
        }
      }

      if (e.touches.length === 0) {
        singlePanRef.current = null;
      }
    },
    [getViewport]
  );

  const cancelSinglePan = useCallback(() => {
    singlePanRef.current = null;
  }, []);

  return {
    handlers: { onMouseDown, onMouseMove, onMouseUp, onTouchStart, onTouchMove, onTouchEnd },
    reactFlowDisabledProps: { panOnDrag: false },
    cancelSinglePan,
  };
}
