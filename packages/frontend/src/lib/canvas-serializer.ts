/**
 * Canvas Serializer
 * Utilities for serializing canvas nodes/edges into AI context strings
 * AI-GEN-003: 선택된 노드 컨텍스트 직렬화
 */

import type { CanvasNode, CanvasEdge } from '@/types/canvas';

/**
 * 선택된 노드 + 연결된 엣지 + 인접 노드를 직렬화
 * AI 채팅 컨텍스트로 전달할 JSON 문자열 반환
 */
export function serializeSelectedContext(
  selectedNodeIds: string[],
  nodes: CanvasNode[],
  edges: CanvasEdge[],
): string {
  if (!selectedNodeIds.length) return '';

  const selectedNodes = nodes.filter((n) => selectedNodeIds.includes(n.id));
  const connectedEdges = edges.filter(
    (e) => selectedNodeIds.includes(e.source) || selectedNodeIds.includes(e.target),
  );

  const adjacentNodeIds = new Set<string>();
  connectedEdges.forEach((e) => {
    adjacentNodeIds.add(e.source);
    adjacentNodeIds.add(e.target);
  });

  const adjacentNodes = nodes.filter(
    (n) => adjacentNodeIds.has(n.id) && !selectedNodeIds.includes(n.id),
  );

  return JSON.stringify({
    selectedNodes: selectedNodes.map((n) => ({
      id: n.id,
      type: n.type,
      data: n.data,
      position: n.position,
    })),
    adjacentNodes: adjacentNodes.map((n) => ({
      id: n.id,
      type: n.type,
      data: n.data,
      position: n.position,
    })),
    edges: connectedEdges.map((e) => ({
      source: e.source,
      target: e.target,
      label: (e as CanvasEdge & { label?: string }).label,
    })),
  });
}
