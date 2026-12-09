/**
 * useEditorCollaboration — Collaboration 도메인 훅 (#1016 #1039)
 *
 * - useCollaboration 래핑
 * - #1039: screenToFlowPosition / setCenter를 ref 기반으로 안정화하여
 *   매 렌더마다 WebSocket 재연결 방지
 * - gestureMouseMoveRef 노출 (useEditorGestures에서 채움)
 */

import { useRef, useCallback, type RefObject } from 'react';
import type * as React from 'react';
import { useReactFlow } from '@xyflow/react';
import { useCollaboration } from '@/hooks/useCollaboration';

interface UseEditorCollaborationOptions {
  canvasId: string | undefined;
  selectedNodeIds: string[];
  reactFlowWrapperRef: RefObject<HTMLDivElement | null>;
}

export function useEditorCollaboration({
  canvasId,
  selectedNodeIds,
  reactFlowWrapperRef,
}: UseEditorCollaborationOptions) {
  const { screenToFlowPosition, setCenter } = useReactFlow();

  // #1039: 함수 참조를 ref로 래핑하여 안정적인 콜백 제공.
  // screenToFlowPosition / setCenter는 ReactFlow 내부에서 렌더마다 새 참조를 반환할 수 있음.
  // 안정적인 래퍼를 useCollaboration에 전달해 WS 재연결 트리거 방지.
  const screenToFlowPositionRef = useRef(screenToFlowPosition);
  screenToFlowPositionRef.current = screenToFlowPosition;
  const stableScreenToFlowPosition = useCallback(
    (pos: { x: number; y: number }) => screenToFlowPositionRef.current(pos),
    [],
  );

  const setCenterRef = useRef(setCenter);
  setCenterRef.current = setCenter;
  const stableSetCenter = useCallback(
    (...args: Parameters<typeof setCenter>) => setCenterRef.current(...args),
    [],
  );

  // gestureMouseMoveRef: useEditorGestures에서 gestureHandlers.onMouseMove로 채워짐
  const gestureMouseMoveRef = useRef<((e: React.MouseEvent) => void) | undefined>(undefined);

  const collab = useCollaboration({
    canvasId,
    selectedNodeIds,
    screenToFlowPosition: stableScreenToFlowPosition,
    setCenter: stableSetCenter,
    reactFlowWrapperRef,
    gestureMouseMoveRef,
  });

  return { ...collab, gestureMouseMoveRef };
}
