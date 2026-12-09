/**
 * useDrawNode — ViewModel for DrawNode (#1212)
 *
 * Extracts all stateful logic from DrawNode:
 * - isDrawing / isEditMode / currentPoints state
 * - svgRef
 * - derived: paths, strokeColor, strokeWidth, isEmpty
 * - all pointer and keyboard handlers
 *
 * Also exports pointsToSvgPath utility for use in the View.
 */
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useCanvasActions } from '@/store/canvasStore';
import type { CanvasNode } from '@/types';

// ── Types & Utils (exported for View) ────────────────────────────────────────

export interface DrawPoint {
  x: number;
  y: number;
}

export function pointsToSvgPath(points: DrawPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${p.x} ${p.y} L ${p.x + 0.1} ${p.y}`;
  }

  let d = `M ${points[0]!.x} ${points[0]!.y}`;

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i]!;
    const curr = points[i + 1]!;
    const midX = (prev.x + curr.x) / 2;
    const midY = (prev.y + curr.y) / 2;
    d += ` Q ${prev.x} ${prev.y} ${midX} ${midY}`;
  }

  const last = points[points.length - 1]!;
  d += ` L ${last.x} ${last.y}`;

  return d;
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useDrawNode({ id, data }: { id: string; data: CanvasNode['data'] }) {
  const { updateNode } = useCanvasActions();
  const [isDrawing, setIsDrawing] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [currentPoints, setCurrentPoints] = useState<DrawPoint[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);

  // useMemo로 paths 안정화 — `?? []` fallback이 매 렌더마다 새 배열을 만들어
  // useCallback deps에 들어가면 매번 재생성되는 문제 회피.
  const paths: DrawPoint[][] = useMemo(
    () => (data.paths as DrawPoint[][] | undefined) ?? [],
    [data.paths],
  );
  const strokeColor = (data.strokeColor as string) ?? 'var(--color-text-primary)';
  const strokeWidth = (data.strokeWidth as number) ?? 2;

  const handleDoubleClick = useCallback(() => {
    if (!data.locked) {
      setIsEditMode(true);
    }
  }, [data.locked]);

  const handleExitEdit = useCallback(() => {
    setIsEditMode(false);
    setIsDrawing(false);
    if (currentPoints.length > 1) {
      const newPaths = [...paths, currentPoints];
      updateNode(id, { data: { ...data, paths: newPaths } });
    }
    setCurrentPoints([]);
  }, [id, data, paths, currentPoints, updateNode]);

  useEffect(() => {
    if (!isEditMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleExitEdit();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isEditMode, handleExitEdit]);

  const getLocalPoint = useCallback((e: React.PointerEvent): DrawPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (!isEditMode) return;
    e.stopPropagation();
    const pt = getLocalPoint(e);
    if (!pt) return;
    setIsDrawing(true);
    setCurrentPoints([pt]);
    (e.target as Element).setPointerCapture(e.pointerId);
  }, [isEditMode, getLocalPoint]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDrawing) return;
    const pt = getLocalPoint(e);
    if (!pt) return;
    setCurrentPoints((prev) => [...prev, pt]);
  }, [isDrawing, getLocalPoint]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isDrawing) return;
    setIsDrawing(false);
    if (currentPoints.length > 1) {
      const newPaths = [...paths, currentPoints];
      updateNode(id, { data: { ...data, paths: newPaths } });
    }
    setCurrentPoints([]);
    (e.target as Element).releasePointerCapture(e.pointerId);
  }, [isDrawing, currentPoints, id, data, paths, updateNode]);

  const isEmpty = paths.length === 0 && currentPoints.length === 0;

  return {
    svgRef,
    isEditMode,
    currentPoints,
    paths,
    strokeColor,
    strokeWidth,
    isEmpty,
    handleDoubleClick,
    handleExitEdit,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
