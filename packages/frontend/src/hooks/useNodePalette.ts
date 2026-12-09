/**
 * useNodePalette — #1155-2 MVVM ViewModel
 *
 * NodePalette 컴포넌트의 모든 비즈니스 로직 캡슐화:
 * - 다이어그램 모드 자동 감지 (detectDiagramMode)
 * - canvasId 변경 시 감지 리셋
 * - 사용자 수동 모드 선택 (override)
 * - activeNodeConfigs 파생 계산
 * - touch drag 상태 (touchDragRef, ghost, handlers)
 * - desktop HTML5 DnD handlers
 *
 * View(NodePalette.tsx)는 이 훅 결과만 소비.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import type { DragEvent } from 'react';

import { useCanvasStore } from '@/store/canvasStore';
import { NODE_TYPE_META } from '@/data/nodeTypes';
import type { CanvasNode, CanvasNodeType } from '@/types';

// ── Types ─────────────────────────────────────────────────────────────────────

export type DiagramMode = 'free' | 'flowchart' | 'mindmap' | 'erd' | 'sequence' | 'orgchart' | 'timeline';

export interface NodeTypeConfig {
  type: CanvasNodeType;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
  descriptionKey: string;
  shortcut?: string;
}

export interface ModeConfig {
  id: DiagramMode;
  icon: string;
  labelKey: string;
  nodeTypes: CanvasNodeType[];
}

const TOUCH_DRAG_THRESHOLD = 8;

// ── Static data (module-level, no re-alloc per render) ────────────────────────

export const MODES: ModeConfig[] = [
  { id: 'free',      icon: '✦', labelKey: 'nodePalette.modes.free',      nodeTypes: ['text', 'sticky', 'file', 'link', 'group', 'embed', 'markdown'] },
  { id: 'flowchart', icon: '◆', labelKey: 'nodePalette.modes.flowchart', nodeTypes: ['flowchart-start', 'flowchart-end', 'flowchart-decision', 'flowchart-process', 'text'] },
  { id: 'mindmap',   icon: '❋', labelKey: 'nodePalette.modes.mindmap',   nodeTypes: ['mindmap-root', 'mindmap-branch', 'mindmap-leaf', 'text'] },
  { id: 'erd',       icon: '▦', labelKey: 'nodePalette.modes.erd',       nodeTypes: ['erd-entity', 'text'] },
  { id: 'sequence',  icon: '⇉', labelKey: 'nodePalette.modes.sequence',  nodeTypes: ['sequence-participant', 'text'] },
  { id: 'orgchart',  icon: '⊞', labelKey: 'nodePalette.modes.orgchart',  nodeTypes: ['org-profile', 'text'] },
  { id: 'timeline',  icon: '⊳', labelKey: 'nodePalette.modes.timeline',  nodeTypes: ['timeline-event', 'timeline-milestone', 'text'] },
];

const allNodeTypeConfigs: NodeTypeConfig[] = NODE_TYPE_META.map((m) => ({
  type: m.type as CanvasNodeType,
  icon: m.icon,
  labelKey: `nodePalette.types.${m.paletteKey}.label`,
  descriptionKey: `nodePalette.types.${m.paletteKey}.description`,
  shortcut: m.shortcut,
}));

export const nodeConfigByType = new Map(allNodeTypeConfigs.map((c) => [c.type, c]));

// ── Pure: mode detection ──────────────────────────────────────────────────────

/**
 * Inspects canvas nodes and returns the best-matching diagram mode.
 * Returns 'free' when canvas is empty or no diagram nodes found.
 * Exported for direct unit-testing.
 */
export function detectDiagramMode(nodes: CanvasNode[]): DiagramMode {
  const typeCount: Record<string, number> = {};
  for (const node of nodes) {
    if (node.type) {
      typeCount[node.type] = (typeCount[node.type] ?? 0) + 1;
    }
  }
  if (typeCount['erd-entity']) return 'erd';
  if (typeCount['flowchart-start'] || typeCount['flowchart-decision']) return 'flowchart';
  if (typeCount['mindmap-root'] || typeCount['mindmap-branch']) return 'mindmap';
  if (typeCount['sequence-participant']) return 'sequence';
  if (typeCount['org-profile']) return 'orgchart';
  if (typeCount['timeline-event'] || typeCount['timeline-milestone']) return 'timeline';
  return 'free';
}

// ── Hook result type ──────────────────────────────────────────────────────────

export interface UseNodePaletteResult {
  // Mode state
  mode: DiagramMode;
  handleModeSelect: (mode: DiagramMode) => void;

  // Derived
  activeModeConfig: ModeConfig;
  activeNodeConfigs: NodeTypeConfig[];

  // Touch drag
  ghost: { x: number; y: number; type: CanvasNodeType } | null;
  touchDragRef: React.MutableRefObject<{
    type: CanvasNodeType;
    touchId: number;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    isDragging: boolean;
  } | null>;
  handleTouchStart: (e: React.TouchEvent<HTMLButtonElement>, type: CanvasNodeType) => void;

  // Desktop DnD
  handleDragStart: (event: DragEvent<HTMLButtonElement>, type: CanvasNodeType) => void;
  handleClick: (type: CanvasNodeType) => void;

  // Callbacks from parent
  onAddNode?: (type: CanvasNodeType) => void;
  onDragStart?: (type: CanvasNodeType) => void;
  onAddNodeAtPosition?: (type: CanvasNodeType, pos: { x: number; y: number }) => void;
}

export interface UseNodePaletteOptions {
  onAddNode?: (type: CanvasNodeType) => void;
  onDragStart?: (type: CanvasNodeType) => void;
  onAddNodeAtPosition?: (type: CanvasNodeType, pos: { x: number; y: number }) => void;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useNodePalette(opts: UseNodePaletteOptions = {}): UseNodePaletteResult {
  const { onAddNode, onDragStart, onAddNodeAtPosition } = opts;

  const nodes = useCanvasStore((s) => s.nodes);
  const canvasId = useCanvasStore((s) => s.canvasId);

  const [mode, setMode] = useState<DiagramMode>('free');
  const autoDetectedRef = useRef(false);
  const prevCanvasIdRef = useRef<string | null>(null);

  // Auto-detect mode from canvas content; reset when canvasId changes
  useEffect(() => {
    if (canvasId !== prevCanvasIdRef.current) {
      autoDetectedRef.current = false;
      prevCanvasIdRef.current = canvasId ?? null;
    }
    if (!autoDetectedRef.current && nodes.length > 0) {
      setMode(detectDiagramMode(nodes));
      autoDetectedRef.current = true;
    }
  }, [nodes, canvasId]);

  const handleModeSelect = useCallback((newMode: DiagramMode) => {
    setMode(newMode);
    autoDetectedRef.current = true; // lock against future auto-detect
  }, []);

  // Derived
  const activeModeConfig: ModeConfig =
    MODES.find((m) => m.id === mode) ?? MODES[0]!;
  const activeNodeConfigs = activeModeConfig.nodeTypes
    .map((type) => nodeConfigByType.get(type))
    .filter((c): c is NodeTypeConfig => c !== undefined);

  // Touch drag
  const touchDragRef = useRef<{
    type: CanvasNodeType;
    touchId: number;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    isDragging: boolean;
  } | null>(null);

  const [ghost, setGhost] = useState<{ x: number; y: number; type: CanvasNodeType } | null>(null);

  useEffect(() => {
    const onMove = (e: TouchEvent) => {
      const drag = touchDragRef.current;
      if (!drag) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === drag.touchId);
      if (!touch) return;
      drag.currentX = touch.clientX;
      drag.currentY = touch.clientY;
      if (!drag.isDragging) {
        const dx = touch.clientX - drag.startX;
        const dy = touch.clientY - drag.startY;
        if (Math.sqrt(dx * dx + dy * dy) > TOUCH_DRAG_THRESHOLD) {
          drag.isDragging = true;
        }
      }
      if (drag.isDragging) {
        e.preventDefault();
        setGhost({ x: touch.clientX, y: touch.clientY, type: drag.type });
      }
    };
    const onEnd = (e: TouchEvent) => {
      const drag = touchDragRef.current;
      if (!drag) return;
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === drag.touchId);
      if (drag.isDragging) {
        e.preventDefault();
        if (touch) onAddNodeAtPosition?.(drag.type, { x: touch.clientX, y: touch.clientY });
        setGhost(null);
      }
      touchDragRef.current = null;
    };
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [onAddNodeAtPosition]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLButtonElement>, type: CanvasNodeType) => {
      const touch = e.touches[0];
      if (!touch) return;
      touchDragRef.current = {
        type,
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        currentX: touch.clientX,
        currentY: touch.clientY,
        isDragging: false,
      };
    },
    []
  );

  const handleDragStart = useCallback(
    (event: DragEvent<HTMLButtonElement>, type: CanvasNodeType) => {
      event.dataTransfer.setData('application/reactflow', type);
      event.dataTransfer.effectAllowed = 'move';
      onDragStart?.(type);
    },
    [onDragStart]
  );

  const handleClick = useCallback(
    (type: CanvasNodeType) => {
      if (touchDragRef.current?.isDragging) return;
      onAddNode?.(type);
    },
    [onAddNode]
  );

  return {
    mode,
    handleModeSelect,
    activeModeConfig,
    activeNodeConfigs,
    ghost,
    touchDragRef,
    handleTouchStart,
    handleDragStart,
    handleClick,
    onAddNode,
    onDragStart,
    onAddNodeAtPosition,
  };
}
