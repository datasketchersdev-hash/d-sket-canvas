/**
 * usePresentationMode — Presentation mode for canvas (#1024)
 *
 * Provides slide-by-slide navigation through canvas nodes.
 * Nodes are ordered top-to-bottom, left-to-right (reading order).
 * Uses ReactFlow's setCenter for smooth transitions.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import type { CanvasNode } from '@/types';

interface PresentationState {
  isActive: boolean;
  currentIndex: number;
  totalSlides: number;
  currentNode: CanvasNode | null;
}

interface UsePresentationModeReturn extends PresentationState {
  start: () => void;
  exit: () => void;
  next: () => void;
  prev: () => void;
  goTo: (index: number) => void;
}

/**
 * Sort nodes in reading order: top-to-bottom, left-to-right.
 * Groups nodes into rows (within 100px vertical tolerance).
 */
function getSlideOrder(nodes: CanvasNode[]): CanvasNode[] {
  if (nodes.length === 0) return [];

  const ROW_TOLERANCE = 100;
  const sorted = [...nodes].sort((a, b) => a.position.y - b.position.y);
  const first = sorted[0];
  if (!first) return [];

  const rows: CanvasNode[][] = [];
  let currentRow: CanvasNode[] = [first];
  let rowY = first.position.y;

  for (let i = 1; i < sorted.length; i++) {
    const node = sorted[i]!;
    if (node.position.y - rowY > ROW_TOLERANCE) {
      rows.push(currentRow.sort((a, b) => a.position.x - b.position.x));
      currentRow = [node];
      rowY = node.position.y;
    } else {
      currentRow.push(node);
    }
  }
  rows.push(currentRow.sort((a, b) => a.position.x - b.position.x));

  return rows.flat();
}

export function usePresentationMode(
  nodes: CanvasNode[],
  setCenter: (x: number, y: number, opts?: { duration?: number; zoom?: number }) => void,
  containerRef: React.RefObject<HTMLElement | null>,
): UsePresentationModeReturn {
  const [isActive, setIsActive] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const slidesRef = useRef<CanvasNode[]>([]);

  // Recompute slide order when entering presentation
  const start = useCallback(() => {
    const slides = getSlideOrder(nodes.filter((n) => n.type !== 'group'));
    if (slides.length === 0) return;
    slidesRef.current = slides;
    setCurrentIndex(0);
    setIsActive(true);

    // Enter fullscreen
    containerRef.current?.requestFullscreen?.().catch(() => {});
  }, [nodes, containerRef]);

  const exit = useCallback(() => {
    setIsActive(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // Navigate to node at current index
  const navigateToSlide = useCallback(
    (index: number) => {
      const slide = slidesRef.current[index];
      if (!slide) return;
      const nodeW = slide.width ?? 200;
      const nodeH = slide.height ?? 100;
      setCenter(
        slide.position.x + nodeW / 2,
        slide.position.y + nodeH / 2,
        { duration: 500, zoom: 1.2 },
      );
    },
    [setCenter],
  );

  const next = useCallback(() => {
    setCurrentIndex((prev) => {
      const nextIdx = Math.min(prev + 1, slidesRef.current.length - 1);
      navigateToSlide(nextIdx);
      return nextIdx;
    });
  }, [navigateToSlide]);

  const prev = useCallback(() => {
    setCurrentIndex((prev) => {
      const prevIdx = Math.max(prev - 1, 0);
      navigateToSlide(prevIdx);
      return prevIdx;
    });
  }, [navigateToSlide]);

  const goTo = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, slidesRef.current.length - 1));
      setCurrentIndex(clamped);
      navigateToSlide(clamped);
    },
    [navigateToSlide],
  );

  // Navigate to first slide on start
  useEffect(() => {
    if (isActive && slidesRef.current.length > 0) {
      navigateToSlide(0);
    }
  }, [isActive, navigateToSlide]);

  // Exit on fullscreen change (user pressed ESC natively)
  useEffect(() => {
    if (!isActive) return;
    const handler = () => {
      if (!document.fullscreenElement) {
        setIsActive(false);
      }
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, [isActive]);

  // Keyboard navigation
  useEffect(() => {
    if (!isActive) return;
    const handler = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case ' ':
          e.preventDefault();
          next();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          prev();
          break;
        case 'Escape':
          e.preventDefault();
          exit();
          break;
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isActive, next, prev, exit]);

  return {
    isActive,
    currentIndex,
    totalSlides: isActive ? slidesRef.current.length : 0,
    currentNode: isActive ? slidesRef.current[currentIndex] ?? null : null,
    start,
    exit,
    next,
    prev,
    goTo,
  };
}
