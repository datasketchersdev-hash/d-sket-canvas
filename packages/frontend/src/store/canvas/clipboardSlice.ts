/**
 * 클립보드 슬라이스 — 복사/붙여넣기
 */

import { generateId } from '@/lib/utils';
import { useSelectionStore } from '../selectionStore';

import type { ClipboardActions, SliceSet, SliceGet } from './types';
import { recordHistoryEntry } from './shared';

export function createClipboardSlice(set: SliceSet, get: SliceGet): ClipboardActions {
  return {
    copyToClipboard: (nodeIds, edgeIds) => {
      const state = get();
      const nodes = state.nodes.filter((n) => nodeIds.includes(n.id));
      const edges = state.edges.filter(
        (e) => edgeIds.includes(e.id) && nodeIds.includes(e.source) && nodeIds.includes(e.target),
      );
      set({ clipboard: { nodes, edges } }, false, 'copyToClipboard');
    },

    pasteFromClipboard: (offsetX = 30, offsetY = 30) => {
      const state = get();
      if (!state.clipboard || state.clipboard.nodes.length === 0) return [];

      const newIds: string[] = [];
      const idMap = new Map<string, string>();

      const newNodes = state.clipboard.nodes.map((node) => {
        const newId = generateId();
        idMap.set(node.id, newId);
        newIds.push(newId);
        return {
          ...node,
          id: newId,
          position: { x: node.position.x + offsetX, y: node.position.y + offsetY },
          selected: true,
        };
      });

      const newEdges = state.clipboard.edges.map((edge) => ({
        ...edge,
        id: generateId(),
        source: idMap.get(edge.source) || edge.source,
        target: idMap.get(edge.target) || edge.target,
        selected: false,
      }));

      const updatedNodes = state.nodes.map((n) => ({ ...n, selected: false }));
      const updatedEdges = state.edges.map((e) => ({ ...e, selected: false }));

      useSelectionStore.getState()._setSelectedNodeIds(newIds);
      useSelectionStore.getState()._setSelectedEdgeIds([]);

      set(
        {
          nodes: [...updatedNodes, ...newNodes],
          edges: [...updatedEdges, ...newEdges],
          selectedNodeIds: newIds,
          selectedEdgeIds: [],
          isDirty: true,
        },
        false,
        'pasteFromClipboard',
      );

      // #763: recordHistoryEntry 헬퍼 사용
      recordHistoryEntry({
        type: 'batch',
        description: `Pasted ${newNodes.length} node${newNodes.length !== 1 ? 's' : ''}`,
        data: { before: null, after: { nodes: newNodes, edges: newEdges }, affectedIds: newIds },
      });

      return newIds;
    },
  };
}
