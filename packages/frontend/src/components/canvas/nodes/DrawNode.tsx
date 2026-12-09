/**
 * DrawNode — Freehand drawing node (#1057)
 *
 * SVG-based pen/brush node. Stores path data as array of points.
 * Supports:
 * - Freehand drawing via pointer events
 * - Stroke color and width customization
 * - Edit mode (double-click to re-draw, escape to finish)
 * - Non-edit display as readonly SVG
 */

import { memo } from 'react';
import { Button } from '@d-sket/design-system';
import { type NodeProps } from '@xyflow/react';
import { SnapNodeResizer } from '../SnapNodeResizer';
import { cn } from '@/lib/utils';
import type { CanvasNode } from '@/types';
import { useDrawNode, pointsToSvgPath } from '@/hooks/mvvm/useDrawNode';

function DrawNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const {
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
  } = useDrawNode({ id, data });

  return (
    <div
      className={cn(
        'relative rounded-2xl border bg-[var(--color-surface)]',
        selected ? 'border-[var(--color-primary)]' : 'border-[var(--color-border)]',
        isEditMode && 'border-dashed border-[var(--color-primary)] cursor-crosshair',
      )}
      onDoubleClick={handleDoubleClick}
      style={{ minWidth: 200, minHeight: 150 }}
    >
      <SnapNodeResizer isVisible={!!selected} minWidth={100} minHeight={80} />

      <svg
        ref={svgRef}
        className="nodrag nowheel w-full h-full"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {/* Existing saved paths */}
        {paths.map((pts, i) => (
          <path
            key={i}
            d={pointsToSvgPath(pts)}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {/* Current drawing path */}
        {currentPoints.length > 0 && (
          <path
            d={pointsToSvgPath(currentPoints)}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.7}
          />
        )}
      </svg>

      {/* Empty state hint */}
      {isEmpty && !isEditMode && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-xs text-[var(--color-text-tertiary)]">
            Double-click to draw
          </span>
        </div>
      )}

      {/* Edit mode indicator */}
      {isEditMode && (
        <div className="absolute top-1 right-1 z-10">
          <Button
            type="button"
            size="xs"
            onClick={handleExitEdit}
            className="h-auto rounded px-2 py-0.5 text-[10px]"
          >
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

export default memo(DrawNode);
