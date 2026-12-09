/**
 * useEditorGestures — 제스처 / 터치 / 모바일 도메인 훅 (#1016)
 *
 * 다음 훅들을 하나의 도메인 훅으로 통합:
 * - useEditorTouchInteractions (toolMode, contextMenu, nodeTap, longPress, pane handlers)
 * - useCanvasGestures (커스텀 pan/zoom 핸들러, reactFlowDisabledProps)
 * - useMobileGestureHandlers (wrapperHandlers, onNodeClick 조합)
 *
 * Hook call order must match original Editor.tsx sequence:
 *   useEditorTouchInteractions → cancelLasso → useCanvasGestures → fill refs → useMobileGestureHandlers
 */

import { useRef, useCallback, type MutableRefObject } from 'react';
import type * as React from 'react';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { useEditorTouchInteractions } from '@/hooks/useEditorTouchInteractions';
import { useCanvasGestures } from '@/hooks/useCanvasGestures';
import { useMobileGestureHandlers } from '@/hooks/useMobileGestureHandlers';
import type { CanvasNode } from '@/types';
import type { OnConnect } from '@xyflow/react';

// ── Types re-used from the wrapped hooks ──────────────────────────────────────

type ChangeNodeTypeFn = Parameters<typeof useEditorTouchInteractions>[0]['handleChangeNodeType'];

interface UseEditorGesturesOptions {
  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string;
  duplicateNodes: (ids: string[]) => string[];
  deleteNodes: (ids: string[]) => void;
  onConnect: OnConnect;
  handleChangeNodeType: ChangeNodeTypeFn;
  /** handleMouseMove from useEditorCollaboration */
  handleMouseMove: (e: React.MouseEvent) => void;
  /** onDragLeave from useCanvasFileHandling */
  onDragLeave: (e: React.DragEvent) => void;
  /** handleCanvasClickForPosition from useImportPosition */
  handleCanvasClickForPosition: (e: React.MouseEvent) => void;
  /** gestureMouseMoveRef created in useEditorCollaboration — filled here after useCanvasGestures */
  gestureMouseMoveRef: MutableRefObject<((e: React.MouseEvent) => void) | undefined>;
}

export function useEditorGestures({
  addNode,
  duplicateNodes,
  deleteNodes,
  onConnect,
  handleChangeNodeType,
  handleMouseMove,
  onDragLeave,
  handleCanvasClickForPosition,
  gestureMouseMoveRef,
}: UseEditorGesturesOptions) {
  const { getViewport, setViewport, screenToFlowPosition } = useReactFlow();
  const storeApi = useStoreApi();

  // REFACTOR-EDITOR-002: cancelSinglePan ref — useEditorTouchInteractions를 먼저 호출한 뒤
  // useCanvasGestures 결과로 채워진다 (순환 의존 해소 패턴 유지).
  const cancelSinglePanRef = useRef<(() => void) | undefined>(undefined);

  // ── Touch / long-press / context menu ──────────────────────────────────
  const {
    toolMode,
    setToolMode,
    contextMenu,
    setContextMenu,
    nodeTap,
    setNodeTap,
    edgeConnectMode,
    showOnboarding,
    setShowOnboarding,
    longPressHandlers,
    handleNodeContextMenuAction,
    handlePaneClick,
    handlePaneDoubleClick,
  } = useEditorTouchInteractions({
    addNode,
    screenToFlowPosition,
    duplicateNodes,
    deleteNodes,
    onConnect,
    cancelSinglePanRef,
    handleChangeNodeType,
  });

  // FE-MOBILE-TOUCH-002: lasso selection 강제 취소 (두 손가락 순차 touchdown 시)
  const cancelLasso = useCallback(() => {
    storeApi.setState({ userSelectionActive: false });
  }, [storeApi]);

  // ── Custom pan/zoom gesture handlers ───────────────────────────────────
  const { handlers: gestureHandlers, reactFlowDisabledProps, cancelSinglePan } = useCanvasGestures({
    getViewport,
    setViewport,
    onTwoFingerStart: cancelLasso,
    toolMode,
    minZoom: 0.1,
    maxZoom: 4,
  });

  // Fill refs after useCanvasGestures completes (ref-based circular dep pattern)
  cancelSinglePanRef.current = cancelSinglePan;
  gestureMouseMoveRef.current = gestureHandlers.onMouseMove;

  // ── Combine into wrapper/node handlers ─────────────────────────────────
  const { wrapperHandlers, onNodeClick } = useMobileGestureHandlers({
    gestureHandlers,
    longPressHandlers,
    handleMouseMove,
    onDragLeave,
    handleCanvasClickForPosition,
    handlePaneDoubleClick,
    setNodeTap,
  });

  return {
    toolMode,
    setToolMode,
    contextMenu,
    setContextMenu,
    nodeTap,
    setNodeTap,
    edgeConnectMode,
    showOnboarding,
    setShowOnboarding,
    handleNodeContextMenuAction,
    handlePaneClick,
    wrapperHandlers,
    onNodeClick,
    reactFlowDisabledProps,
  };
}
