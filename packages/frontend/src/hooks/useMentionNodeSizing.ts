/**
 * useMentionNodeSizing — #1147 mentionCount 비례 노드 크기 조정
 *
 * mentionCount에 따라 ReactFlow nodes 배열의 style.width/height를 스케일.
 * 1회 = base(1.0x), 5회+ = 1.5x (선형 보간).
 *
 * - mentionCount 없는 노드 → 원본 그대로 반환 (no alloc)
 * - 전체 노드 중 mentionCount > 1인 노드가 없으면 → 배열 그대로 반환
 */

import { useMemo } from 'react';
import type { CanvasNode } from '@/types';

const MIN_COUNT = 1;
const MAX_COUNT = 5;
const MAX_SCALE = 1.5;

function getMentionScale(count: number): number {
  if (count <= MIN_COUNT) return 1;
  const clamped = Math.min(count, MAX_COUNT);
  return 1 + ((clamped - MIN_COUNT) / (MAX_COUNT - MIN_COUNT)) * (MAX_SCALE - 1);
}

export function useMentionNodeSizing(nodes: CanvasNode[]): CanvasNode[] {
  return useMemo(() => {
    if (!nodes.some((n) => (n.data.mentionCount ?? 0) > MIN_COUNT)) return nodes;

    return nodes.map((node) => {
      const count = node.data.mentionCount ?? 0;
      if (count <= MIN_COUNT) return node;

      const scale = getMentionScale(count);
      const baseWidth = (node.style?.width as number | undefined) ?? node.measured?.width ?? 200;
      const baseHeight = (node.style?.height as number | undefined) ?? node.measured?.height ?? 100;

      return {
        ...node,
        style: {
          ...node.style,
          width: Math.round(baseWidth * scale),
          height: Math.round(baseHeight * scale),
        },
      };
    });
  }, [nodes]);
}
