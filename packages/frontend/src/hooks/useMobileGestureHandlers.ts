/**
 * useMobileGestureHandlers — #862
 *
 * Editor.tsx 캔버스 래퍼 div에 인라인으로 선언되어 있던 모바일 제스처 핸들러
 * (touch capture, mouse, node tap 등 ~70줄)를 커스텀 훅으로 추출.
 *
 * 제공하는 것:
 * 1. wrapperHandlers — 캔버스 래퍼 div에 spread할 이벤트 핸들러 모음
 * 2. onNodeClick     — ReactFlow onNodeClick에 전달할 모바일 탭 감지 핸들러
 */
import { useCallback, useMemo } from 'react';
import type * as React from 'react';
import type { Node } from '@xyflow/react';
import { useCanvasStore } from '@/store/canvasStore';

interface GestureHandlers {
  onMouseDown: (e: React.MouseEvent) => void;
  onMouseMove: (e: React.MouseEvent) => void;
  onMouseUp: (e: React.MouseEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
}

interface LongPressHandlers {
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
}

interface UseMobileGestureHandlersOptions {
  gestureHandlers: GestureHandlers;
  longPressHandlers: LongPressHandlers;
  handleMouseMove: (e: React.MouseEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  handleCanvasClickForPosition: (e: React.MouseEvent) => void;
  handlePaneDoubleClick: (e: React.MouseEvent) => void;
  setNodeTap: (tap: { nodeId: string; position: { x: number; y: number } } | null) => void;
}

export function useMobileGestureHandlers({
  gestureHandlers,
  longPressHandlers,
  handleMouseMove,
  onDragLeave,
  handleCanvasClickForPosition,
  handlePaneDoubleClick,
  setNodeTap,
}: UseMobileGestureHandlersOptions) {
  // #69: capture phase에서 gesture + longPress 둘 다 실행
  // ReactFlow 내부 stopPropagation에 영향받지 않도록 capture phase 사용
  const onTouchStartCapture = useCallback(
    (e: React.TouchEvent) => {
      gestureHandlers.onTouchStart(e);
      longPressHandlers.onTouchStart(e);
    },
    [gestureHandlers, longPressHandlers],
  );

  const onTouchMoveCapture = useCallback(
    (e: React.TouchEvent) => {
      // longPress moveThreshold 체크가 capture phase에서 실행되어야
      // ReactFlow가 이벤트를 소비해도 타이머가 정상 취소됨
      gestureHandlers.onTouchMove(e);
      longPressHandlers.onTouchMove(e);
    },
    [gestureHandlers, longPressHandlers],
  );

  // MOBILE-UX-002: capture phase — ReactFlow 노드 내 stopPropagation이 있어도
  // 타이머 취소/onTap 콜백이 반드시 실행되어야 탭/롱프레스 판정이 정확함
  const onTouchEndCapture = useCallback(
    (e: React.TouchEvent) => {
      gestureHandlers.onTouchEnd(e);
      longPressHandlers.onTouchEnd(e);
    },
    [gestureHandlers, longPressHandlers],
  );

  // 캔버스 래퍼 div에 spread할 이벤트 핸들러
  const wrapperHandlers = useMemo(
    () => ({
      onMouseDown: gestureHandlers.onMouseDown,
      onMouseMove: handleMouseMove,
      onMouseUp: gestureHandlers.onMouseUp,
      onTouchStartCapture,
      onTouchMoveCapture,
      onTouchEndCapture,
      onDragLeave,
      onClick: handleCanvasClickForPosition,
      onDoubleClick: handlePaneDoubleClick,
    }),
    [
      gestureHandlers.onMouseDown,
      gestureHandlers.onMouseUp,
      handleMouseMove,
      onTouchStartCapture,
      onTouchMoveCapture,
      onTouchEndCapture,
      onDragLeave,
      handleCanvasClickForPosition,
      handlePaneDoubleClick,
    ],
  );

  // MOBILE-UX-003: 노드 클릭/탭 → 선택 + 모바일 더보기(⋯) 표시
  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      // 노드 선택 강제 적용 (핸들 표시용 — ReactFlow 자체 선택이 불안정한 케이스 대응)
      useCanvasStore.getState().selectNodes([node.id]);

      // 모바일(768px 미만)에서만 NodeTapIndicator 표시
      if (window.innerWidth < 768) {
        const nodeEl = document.querySelector(`.react-flow__node[data-id="${node.id}"]`);
        if (nodeEl) {
          const rect = nodeEl.getBoundingClientRect();
          setNodeTap({
            nodeId: node.id,
            position: { x: rect.left + rect.width / 2, y: rect.top },
          });
        }
      }
    },
    [setNodeTap],
  );

  return { wrapperHandlers, onNodeClick };
}
