/**
 * useEditorTouchInteractions
 * Editor.tsx에서 모바일 터치/탭/롱프레스 관련 상태와 핸들러를 분리.
 * toolMode, contextMenu, nodeTap, edgeConnectMode, showOnboarding + longPress 로직.
 *
 * #545: 모바일 탭/롱프레스 핵심 상태(nodeTap, edgeConnectMode, longPressHandlers)는
 * useMobileTapGesture 훅으로 위임.
 */
import type * as React from 'react';
import { useState, useCallback, type MutableRefObject } from 'react';
import { type ToolMode } from '@/hooks/useCanvasGestures';
import { type NodeContextMenuAction } from '@/components/canvas/NodeContextMenu';
import { type CanvasNodeType, type CanvasNode } from '@/types';
import type { OnConnect } from '@xyflow/react';
import { useCanvasStore } from '@/store/canvasStore';
import { useMobileTapGesture } from '@/hooks/useMobileTapGesture';

interface UseEditorTouchInteractionsOptions {
  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string;
  screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number };
  duplicateNodes: (ids: string[]) => string[];
  deleteNodes: (ids: string[]) => void;
  onConnect: OnConnect;
  /**
   * cancelSinglePan ref — useCanvasGestures의 cancelSinglePan을 ref로 전달하여
   * useEditorTouchInteractions → useCanvasGestures 순환 의존을 방지.
   * Editor.tsx에서 useCanvasGestures 호출 직후 cancelSinglePanRef.current에 채워진다.
   */
  cancelSinglePanRef: MutableRefObject<(() => void) | undefined>;
  handleChangeNodeType: (nodeIds: string[], newType: CanvasNodeType) => void;
}

export function useEditorTouchInteractions({
  addNode,
  screenToFlowPosition,
  duplicateNodes,
  deleteNodes,
  onConnect,
  cancelSinglePanRef,
  handleChangeNodeType,
}: UseEditorTouchInteractionsOptions) {
  const [toolMode, setToolMode] = useState<ToolMode>(() =>
    window.innerWidth >= 640 ? 'select' : 'pointer',
  );

  // 모바일 컨텍스트 메뉴 상태 (Phase 2)
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    position: { x: number; y: number };
  } | null>(null);

  // 모바일 온보딩 표시 여부 (Phase 2)
  const [showOnboarding, setShowOnboarding] = useState(() => {
    // 모바일에서만 표시 (640px 미만)
    if (window.innerWidth >= 640) return false;
    try {
      return localStorage.getItem('mobile-gesture-onboarded') !== 'true';
    } catch {
      return false;
    }
  });

  // #545: 모바일 탭/롱프레스 핵심 상태 → useMobileTapGesture 훅으로 위임
  // cancelSinglePanRef를 직접 함수로 래핑하여 ref 기반 순환 의존 유지
  const {
    nodeTap,
    setNodeTap,
    edgeConnectMode,
    setEdgeConnectMode,
    longPressHandlers,
    clearTapState,
  } = useMobileTapGesture({
    delay: 500,
    moveThreshold: 20,
    cancelSinglePan: () => cancelSinglePanRef.current?.(),
    toolMode,
    setToolMode,
    onConnect,
    // 노드 탭 시 ReactFlow 선택 상태 동기화
    onNodeTap: (nodeId) => {
      useCanvasStore.getState().selectNodes([nodeId]);
    },
  });

  // NodeContextMenu 액션 핸들러 (Phase 2)
  const handleNodeContextMenuAction = useCallback(
    (action: NodeContextMenuAction) => {
      if (!contextMenu) return;
      const { nodeId } = contextMenu;

      if (typeof action === 'object' && action.type === 'convert') {
        // 타입 변환: handleChangeNodeType 재사용
        handleChangeNodeType([nodeId], action.newType);
        return;
      }

      switch (action) {
        case 'copy':
          // 노드 선택 후 클립보드 복사 (향후 확장 — 현재는 선택만)
          useCanvasStore.getState().selectNodes([nodeId]);
          break;
        case 'duplicate':
          duplicateNodes([nodeId]);
          break;
        case 'delete':
          deleteNodes([nodeId]);
          break;
        case 'color':
          // 향후 색상 변경 다이얼로그 연결
          useCanvasStore.getState().selectNodes([nodeId]);
          break;
      }
    },
    [contextMenu, duplicateNodes, deleteNodes, handleChangeNodeType],
  );

  // #320: Memoize pane click handler to prevent ReactFlow re-renders on each render
  const handlePaneClick = useCallback(() => {
    clearTapState();
  }, [clearTapState]);

  /**
   * FE-MOBILE-UX-001 P2: 빈 캔버스 더블탭/더블클릭 → 기본 텍스트 노드 생성
   * - `.react-flow__pane` 타겟 확인 → 노드/엣지 더블클릭과 구분
   * - `screenToFlowPosition`으로 화면 좌표 → 캔버스 좌표 변환
   */
  const handlePaneDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      // pane(빈 배경)만 처리 — 노드/엣지/UI 요소 클릭 제외
      const target = e.target as HTMLElement;
      if (!target.classList.contains('react-flow__pane')) return;
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode({ type: 'text', position, data: { type: 'text', text: '' } });
    },
    [screenToFlowPosition, addNode],
  );

  return {
    toolMode,
    setToolMode,
    contextMenu,
    setContextMenu,
    nodeTap,
    setNodeTap,
    edgeConnectMode,
    setEdgeConnectMode,
    showOnboarding,
    setShowOnboarding,
    longPressHandlers,
    handleNodeContextMenuAction,
    handlePaneClick,
    handlePaneDoubleClick,
  };
}
