/**
 * useProgressiveNodes (#1050)
 *
 * 대용량 캔버스(노드 수 > THRESHOLD) 초기 로딩 시 단계적 렌더링.
 * 첫 프레임에 BATCH_SIZE 개 노드를 표시하고, 이후 매 프레임마다
 * BATCH_SIZE 씩 추가 렌더링하여 브라우저 블로킹을 방지.
 *
 * - 노드 수 ≤ THRESHOLD: 전체 즉시 반환 (no overhead)
 * - AI 생성 중(skip=true): 전체 즉시 반환 (streaming 방해 방지)
 * - 로딩 완료 후 노드 변경(편집 등): 즉시 반영 (is완전 후 pass-through)
 */

import { useState, useEffect, useRef } from 'react';
import type { CanvasNode } from '@/types';

const PROGRESSIVE_THRESHOLD = 100;
const BATCH_SIZE = 50;
const BATCH_INTERVAL_MS = 16; // ~1 animation frame

export function useProgressiveNodes(nodes: CanvasNode[], skip = false): CanvasNode[] {
  // 프로그레시브 렌더링이 필요한지 여부
  const needsProgressive = !skip && nodes.length > PROGRESSIVE_THRESHOLD;

  const [renderedCount, setRenderedCount] = useState(() =>
    needsProgressive ? BATCH_SIZE : nodes.length
  );
  const [isComplete, setIsComplete] = useState(() => !needsProgressive);

  // 이전 nodes 참조 — identity 변경(새 캔버스 로드) 감지
  const prevNodesRef = useRef(nodes);

  useEffect(() => {
    if (skip) {
      setIsComplete(true);
      return;
    }

    const prevNodes = prevNodesRef.current;
    prevNodesRef.current = nodes;

    // 새 캔버스로 교체된 경우 (identity 변경 + 대용량)
    if (nodes !== prevNodes && nodes.length > PROGRESSIVE_THRESHOLD) {
      setRenderedCount(BATCH_SIZE);
      setIsComplete(false);
      return;
    }

    // 기존 노드 수가 threshold 이하로 줄었으면 완료
    if (nodes.length <= PROGRESSIVE_THRESHOLD) {
      setIsComplete(true);
    }
  }, [nodes, skip]);

  // 배치 단위 렌더링 — 완료될 때까지 BATCH_INTERVAL_MS마다 카운트 증가
  useEffect(() => {
    if (isComplete) return;

    if (renderedCount >= nodes.length) {
      setIsComplete(true);
      return;
    }

    const timer = setTimeout(() => {
      setRenderedCount((c) => {
        const next = c + BATCH_SIZE;
        if (next >= nodes.length) {
          setIsComplete(true);
          return nodes.length;
        }
        return next;
      });
    }, BATCH_INTERVAL_MS);

    return () => clearTimeout(timer);
  }, [isComplete, renderedCount, nodes.length]);

  // 완료 후: 전체 노드 pass-through (편집 등 incremental 변경 즉시 반영)
  if (isComplete || skip) return nodes;
  return nodes.slice(0, renderedCount);
}
