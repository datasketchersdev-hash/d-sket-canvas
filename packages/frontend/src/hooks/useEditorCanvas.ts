/**
 * useEditorCanvas — Canvas 도메인 통합 훅 (#1016)
 *
 * 다음 훅들을 하나의 도메인 훅으로 통합:
 * - Canvas 스토어 셀렉터 (nodes, edges, settings, ...)
 * - useCanvasLoader (로딩/에러/grid/minimap 상태)
 * - useCanvasInteractions (노드/엣지 CRUD 핸들러)
 * - useNodeDragHandling / useNodeResizeHandling
 * - selectedNodes 메모이제이션 (#1017)
 * - useNodeTypeChangerPosition
 * - snapGrid 메모이제이션
 */

import { useMemo } from 'react';
import { useReactFlow } from '@xyflow/react';

import {
  useCanvasNodes,
  useCanvasEdges,
  useCanvasSettings,
  useCanvasLoading,
  useCanvasName,
  useCanvasActions,
  useCanvasSelection,
  useCanvasMeta,
  useCanvasClipboard,
} from '@/store/canvasStore';
import { useCanvasLoader } from '@/hooks/useCanvasLoader';
import { useCanvasInteractions } from '@/hooks/useCanvasInteractions';
import { useNodeDragHandling } from '@/hooks/useNodeDragHandling';
import { useNodeResizeHandling } from '@/hooks/useNodeResizeHandling';
import { useNodeTypeChangerPosition } from '@/components/canvas/NodeTypeChanger';
import { defaultNodeConfig } from '@/components/canvas/nodes';

export function useEditorCanvas(canvasId: string | undefined) {
  const { screenToFlowPosition, fitView, setCenter } = useReactFlow();

  // ── Canvas store selectors ──────────────────────────────────────────────
  const nodes = useCanvasNodes();
  const edges = useCanvasEdges();
  const settings = useCanvasSettings();
  const isLoading = useCanvasLoading();
  const canvasName = useCanvasName();

  const {
    onNodesChange,
    onEdgesChange,
    addEdge,
    addNode,
    addNodes,
    updateNode,
    updateEdge,
    deleteNode,
    duplicateNodes,
    deleteNodes,
  } = useCanvasActions();

  const { selectedNodeIds, selectedEdgeIds, selectAll } = useCanvasSelection();
  const { setCanvasName, updateSettings } = useCanvasMeta();
  const { copyToClipboard, pasteFromClipboard } = useCanvasClipboard();

  // ── Canvas loader (error, grid/minimap UI state) ────────────────────────
  const { error, isGridVisible, setIsGridVisible, isMinimapVisible, setIsMinimapVisible } =
    useCanvasLoader({ canvasId, fitView });

  // ── PERF-004: snapGrid — settings.gridSize 변경 시에만 새 참조 ──────────
  const snapGrid = useMemo(
    () => [settings.gridSize ?? 20, settings.gridSize ?? 20] as [number, number],
    [settings.gridSize],
  );

  // ── Canvas CRUD interactions ────────────────────────────────────────────
  const {
    handleAddNode,
    onConnect,
    handleDuplicate,
    handleChangeNodeType,
    handleCopy,
    handleCut,
    handlePaste,
    onReconnect,
  } = useCanvasInteractions({
    defaultNodeConfig,
    addNode,
    addEdge,
    updateNode,
    deleteNodes,
    duplicateNodes,
    copyToClipboard,
    pasteFromClipboard,
    screenToFlowPosition,
    nodes,
    selectedNodeIds,
    selectedEdgeIds,
  });

  // ── Drag / resize snap ──────────────────────────────────────────────────
  const { snapGuides, onNodeDragStart, onNodeDrag, onNodeDragStop } =
    useNodeDragHandling(nodes, onNodesChange);

  const { resizeGuides, resizeSnapCtx } = useNodeResizeHandling(nodes);

  // ── #1017: selectedNodes — new array only when selectedNodeIds changes ──
  // selectedNodeIds from useCanvasSelection is a stable array ref when unchanged,
  // so this useMemo avoids re-filtering on unrelated node property updates.
  const selectedNodes = useMemo(
    () => nodes.filter((n) => selectedNodeIds.includes(n.id)),
    [nodes, selectedNodeIds],
  );

  const { screenPosition: nodeTypeChangerScreenPos } =
    useNodeTypeChangerPosition(selectedNodes);

  return {
    // State
    nodes,
    edges,
    settings,
    isLoading,
    canvasName,
    // Loader
    error,
    isGridVisible,
    setIsGridVisible,
    isMinimapVisible,
    setIsMinimapVisible,
    // Store actions (raw)
    onNodesChange,
    onEdgesChange,
    addNode,
    addNodes,
    addEdge,
    updateNode,
    updateEdge,
    deleteNode,
    duplicateNodes,
    deleteNodes,
    selectedNodeIds,
    selectedEdgeIds,
    selectAll,
    setCanvasName,
    updateSettings,
    // Interaction handlers
    handleAddNode,
    onConnect,
    handleDuplicate,
    handleChangeNodeType,
    handleCopy,
    handleCut,
    handlePaste,
    onReconnect,
    // Drag / resize
    snapGrid,
    snapGuides,
    resizeGuides,
    resizeSnapCtx,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
    // Selection UI
    selectedNodes,
    nodeTypeChangerScreenPos,
    // ReactFlow
    fitView,
    setCenter,
    screenToFlowPosition,
  };
}
