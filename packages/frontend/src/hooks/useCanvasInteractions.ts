/**
 * useCanvasInteractions
 * Editor.tsx에서 캔버스 CRUD 핸들러들을 분리.
 * 노드/엣지 추가/연결/복사/붙여넣기/타입변경/재연결 등 인터랙션 콜백 모음.
 */
import { useCallback } from 'react';
import { generateId } from '@/lib/utils';
import type { DefaultNodeConfig } from '@/contexts/NodeTypesContext';
import { type CanvasNodeType, type CanvasEdge, type CanvasNode } from '@/types';
import type { OnConnect, Connection } from '@xyflow/react';
import { useCanvasStore } from '@/store/canvasStore';

interface UseCanvasInteractionsOptions {
  /** #917: 직접 import 대신 props로 주입 */
  defaultNodeConfig: DefaultNodeConfig;
  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string;
  addEdge: (edge: Omit<CanvasEdge, 'id'> & { id?: string }) => string;
  updateNode: (nodeId: string, updates: Partial<CanvasNode>) => void;
  deleteNodes: (ids: string[]) => void;
  duplicateNodes: (ids: string[]) => string[];
  copyToClipboard: (nodeIds: string[], edgeIds: string[]) => void;
  pasteFromClipboard: (dx: number, dy: number) => void;
  screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number };
  nodes: CanvasNode[];
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
}

export function useCanvasInteractions({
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
}: UseCanvasInteractionsOptions) {

  const handleAddNode = useCallback(
    (type: CanvasNodeType, position?: { x: number; y: number }) => {
      const config = defaultNodeConfig[type];
      const nodePosition =
        position ??
        screenToFlowPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        });

      addNode({
        type,
        position: nodePosition,
        data: config.data,
        width: config.width,
        height: config.height,
        style: {
          width: config.width,
          height: config.height,
        },
      });
    },
    [addNode, screenToFlowPosition, defaultNodeConfig],
  );

  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target) {
        addEdge({
          id: generateId(),
          source: connection.source,
          target: connection.target,
          sourceHandle: connection.sourceHandle ?? undefined,
          targetHandle: connection.targetHandle ?? undefined,
          type: 'default',
        });
      }
    },
    [addEdge],
  );

  const handleDuplicate = useCallback(() => {
    if (selectedNodeIds.length > 0) {
      duplicateNodes(selectedNodeIds);
    }
  }, [selectedNodeIds, duplicateNodes]);

  const handleChangeNodeType = useCallback(
    (nodeIds: string[], newType: CanvasNodeType) => {
      for (const nodeId of nodeIds) {
        const node = nodes.find((n) => n.id === nodeId);
        if (!node) continue;
        // data.text / data.color 유지, type 필드는 새 타입으로 교체
        updateNode(nodeId, {
          type: newType,
          data: {
            ...node.data,
            type: newType,
          },
        });
      }
    },
    [nodes, updateNode],
  );

  const handleCopy = useCallback(() => {
    copyToClipboard(selectedNodeIds, selectedEdgeIds);
  }, [copyToClipboard, selectedNodeIds, selectedEdgeIds]);

  const handleCut = useCallback(() => {
    copyToClipboard(selectedNodeIds, selectedEdgeIds);
    deleteNodes(selectedNodeIds);
  }, [copyToClipboard, deleteNodes, selectedNodeIds, selectedEdgeIds]);

  const handlePaste = useCallback(() => {
    pasteFromClipboard(30, 30);
  }, [pasteFromClipboard]);

  const onReconnect = useCallback(
    (oldEdge: CanvasEdge, newConnection: Connection) => {
      useCanvasStore.getState().deleteEdges([oldEdge.id]);
      if (newConnection.source && newConnection.target) {
        addEdge({
          source: newConnection.source,
          target: newConnection.target,
          sourceHandle: newConnection.sourceHandle ?? undefined,
          targetHandle: newConnection.targetHandle ?? undefined,
          type: oldEdge.type ?? 'default',
          // BE-EDGE-SAVE-001: preserve style data from old edge on reconnect
          data: oldEdge.data,
          label: oldEdge.label,
          markerStart: oldEdge.markerStart,
          markerEnd: oldEdge.markerEnd,
        });
      }
    },
    [addEdge],
  );

  return {
    handleAddNode,
    onConnect,
    handleDuplicate,
    handleChangeNodeType,
    handleCopy,
    handleCut,
    handlePaste,
    onReconnect,
  };
}
