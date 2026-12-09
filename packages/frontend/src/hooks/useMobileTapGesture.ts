/**
 * useMobileTapGesture — 모바일 탭/롱프레스 제스처 처리 훅 (MOBILE-UX-002)
 *
 * ## 동작
 * - 짧은 탭(노드 위): ⋯ 아이콘 표시 (NodeTapIndicator)
 * - 짧은 탭(빈 공간, edgeConnectMode 중): 근접 노드 25px 스냅 후 엣지 생성
 * - 롱프레스(노드 위): 엣지 연결 드래그 모드 진입 (vibrate 40ms)
 * - 롱프레스(빈 공간): select ↔ pointer 툴 모드 토글
 *
 * ## 반환
 * - nodeTap: 현재 탭된 노드 ID + 화면 좌표
 * - edgeConnectMode: 현재 롱프레스로 선택된 소스 노드 ID (null = 비활성)
 * - longPressHandlers: useLongPress 반환값 (onTouchStart/Move/End)
 * - clearTapState: nodeTap + edgeConnectMode를 모두 초기화
 */

import { useState, useCallback } from 'react';
import type { OnConnect } from '@xyflow/react';

import { useLongPress, type UseLongPressResult } from '@/hooks/useLongPress';
import type { ToolMode } from '@/hooks/useCanvasGestures';

export interface NodeTapState {
  nodeId: string;
  position: { x: number; y: number };
}

export interface UseMobileTapGestureOptions {
  /** 롱프레스 판정 시간 (ms), 기본값: 500 */
  delay?: number;
  /** 이동 허용 반경 (px), 기본값: 10 */
  moveThreshold?: number;
  /** useCanvasGestures의 cancelSinglePan — 탭/롱프레스 시 pan 취소 */
  cancelSinglePan: () => void;
  /** 현재 툴 모드 */
  toolMode: ToolMode;
  /** 툴 모드 변경 setter */
  setToolMode: React.Dispatch<React.SetStateAction<ToolMode>>;
  /** ReactFlow onConnect 콜백 — 엣지 생성 */
  onConnect: OnConnect;
  /**
   * 노드 탭 확정 시 추가 로직 (optional).
   * 예: useCanvasStore.getState().selectNodes([nodeId])
   */
  onNodeTap?: (nodeId: string) => void;
}

export interface UseMobileTapGestureReturn {
  nodeTap: NodeTapState | null;
  setNodeTap: React.Dispatch<React.SetStateAction<NodeTapState | null>>;
  edgeConnectMode: string | null;
  setEdgeConnectMode: React.Dispatch<React.SetStateAction<string | null>>;
  longPressHandlers: UseLongPressResult;
  /** nodeTap + edgeConnectMode 동시 초기화 */
  clearTapState: () => void;
}

/** 엣지 연결 스냅 반경 (px) — MOBILE-UX-002 */
const SNAP_RADIUS = 25;

export function useMobileTapGesture({
  delay = 500,
  moveThreshold = 10,
  cancelSinglePan,
  setToolMode,
  onConnect,
  onNodeTap,
}: UseMobileTapGestureOptions): UseMobileTapGestureReturn {
  // MOBILE-UX-002: 노드 단순 탭 → ⋯ 아이콘 표시
  const [nodeTap, setNodeTap] = useState<NodeTapState | null>(null);

  // MOBILE-UX-002: 롱프레스 → 엣지 연결 드래그 모드 (탭으로 대상 노드 선택)
  const [edgeConnectMode, setEdgeConnectMode] = useState<string | null>(null);

  const clearTapState = useCallback(() => {
    setNodeTap(null);
    setEdgeConnectMode(null);
  }, []);

  // 짧은 탭 핸들러
  const onTap = useCallback(
    (position: { x: number; y: number }, target: HTMLElement | null) => {
      // Primary: touch.target 기반 hit test
      let nodeEl = target?.closest('.react-flow__node') as HTMLElement | null;

      // Fallback: elementFromPoint — 오버레이로 인해 target이 노드를 놓친 경우
      if (!nodeEl) {
        const elAtPoint = document.elementFromPoint(position.x, position.y);
        nodeEl = (elAtPoint?.closest('.react-flow__node') as HTMLElement) ?? null;
      }

      if (nodeEl) {
        const nodeId = nodeEl.dataset.id ?? '';
        if (nodeId) {
          // toolMode=pointer 팬 충돌 방지: 노드 탭 감지 시 팬 취소
          cancelSinglePan();

          // edgeConnectMode 중 다른 노드 탭 → 엣지 생성
          if (edgeConnectMode && edgeConnectMode !== nodeId) {
            onConnect({ source: edgeConnectMode, target: nodeId, sourceHandle: null, targetHandle: null });
            setEdgeConnectMode(null);
            setNodeTap(null);
            return;
          }
          // 일반 탭 → 추가 로직(예: 노드 선택) + ⋯ 표시
          onNodeTap?.(nodeId);
          setNodeTap({ nodeId, position });
          setEdgeConnectMode(null);
        }
      } else {
        // 빈 공간 탭: edgeConnectMode 중이면 근접 노드 스냅 시도 (MOBILE-UX-002 엣지 스냅)
        if (edgeConnectMode) {
          // 탭 위치 기준 SNAP_RADIUS px 이내 가장 가까운 노드에 자동 스냅
          const nodeEls = document.querySelectorAll<HTMLElement>('.react-flow__node[data-id]');
          let closestId: string | null = null;
          let minDist = SNAP_RADIUS;
          nodeEls.forEach((el) => {
            const nId = el.dataset.id;
            if (!nId || nId === edgeConnectMode) return;
            const r = el.getBoundingClientRect();
            // 탭 포인트와 노드 사각형의 최단거리 (내부면 0)
            const dx = Math.max(r.left - position.x, 0, position.x - r.right);
            const dy = Math.max(r.top - position.y, 0, position.y - r.bottom);
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < minDist) { minDist = dist; closestId = nId; }
          });
          if (closestId) {
            onConnect({ source: edgeConnectMode, target: closestId, sourceHandle: null, targetHandle: null });
            setEdgeConnectMode(null);
            setNodeTap(null);
            return;
          }
        }
        // 스냅 실패 or 일반 빈 공간 탭 → 상태 초기화
        setNodeTap(null);
        setEdgeConnectMode(null);
      }
    },
    [edgeConnectMode, onConnect, cancelSinglePan, onNodeTap],
  );

  // 롱프레스 핸들러
  const onLongPress = useCallback(
    (_position: { x: number; y: number }, target: HTMLElement | null) => {
      cancelSinglePan();
      const nodeEl = target?.closest('.react-flow__node') as HTMLElement | null;
      if (nodeEl) {
        const nodeId = nodeEl.dataset.id ?? '';
        if (nodeId) {
          navigator.vibrate?.(40);
          setNodeTap(null);
          setEdgeConnectMode(nodeId);
        }
      } else {
        // 빈 공간 롱프레스 → select ↔ pointer 토글
        setNodeTap(null);
        setEdgeConnectMode(null);
        setToolMode((prev) => prev === 'select' ? 'pointer' : 'select');
      }
    },
    [cancelSinglePan, setToolMode],
  );

  const longPressHandlers = useLongPress({
    delay,
    moveThreshold,
    onTap,
    onLongPress,
  });

  return {
    nodeTap,
    setNodeTap,
    edgeConnectMode,
    setEdgeConnectMode,
    longPressHandlers,
    clearTapState,
  };
}
