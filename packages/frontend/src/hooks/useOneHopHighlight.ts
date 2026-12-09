/**
 * useOneHopHighlight — 1-hop 하이라이트 (#1143)
 *
 * 노드가 선택되면 직접 연결된(1-hop) 노드/엣지만 highlight,
 * 나머지는 `one-hop-dimmed` CSS 클래스로 dim 처리.
 *
 * - 선택 없음 → 원본 배열 그대로 반환 (노 alloc)
 * - 선택 있음 → className에 접미 추가 (노드/엣지 clone)
 * - multi-select 지원: 선택된 모든 노드의 이웃 합집합
 *
 * CSS는 diagram.css의 `.one-hop-*` 규칙에서 처리.
 */

import { useMemo } from 'react';
import type { CanvasNode, CanvasEdge } from '@/types';

export function useOneHopHighlight(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  selectedNodeIds: string[],
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  return useMemo(() => {
    // No selection — return originals unchanged (no object churn for React Flow)
    if (selectedNodeIds.length === 0) return { nodes, edges };

    const selectedSet = new Set(selectedNodeIds);

    // Collect 1-hop neighbor node IDs + relevant edge IDs
    const neighborNodeIds = new Set<string>();
    const relevantEdgeIds = new Set<string>();

    for (const edge of edges) {
      const srcSelected = selectedSet.has(edge.source);
      const tgtSelected = selectedSet.has(edge.target);
      if (srcSelected || tgtSelected) {
        relevantEdgeIds.add(edge.id);
        if (srcSelected) neighborNodeIds.add(edge.target);
        if (tgtSelected) neighborNodeIds.add(edge.source);
      }
    }

    const highlightedNodes = nodes.map((node) => {
      const cls = selectedSet.has(node.id)
        ? 'one-hop-selected'
        : neighborNodeIds.has(node.id)
          ? 'one-hop-neighbor'
          : 'one-hop-dimmed';
      const base = node.className ? `${node.className} ` : '';
      return { ...node, className: `${base}${cls}` };
    });

    const highlightedEdges = edges.map((edge) => {
      const cls = relevantEdgeIds.has(edge.id) ? 'one-hop-edge-neighbor' : 'one-hop-dimmed';
      const base = edge.className ? `${edge.className} ` : '';
      return { ...edge, className: `${base}${cls}` };
    });

    return { nodes: highlightedNodes, edges: highlightedEdges };
  }, [nodes, edges, selectedNodeIds]);
}
