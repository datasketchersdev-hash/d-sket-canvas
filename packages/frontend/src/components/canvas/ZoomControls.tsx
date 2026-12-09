import { memo } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Minus, Plus } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useZoomControls } from '@/hooks/useZoomControls';

interface ZoomControlsProps {
  /** Called when fit view is triggered */
  onFitView?: () => void;
  /** Show zoom percentage */
  showPercentage?: boolean;
  /** Custom class name */
  className?: string;
  /** Orientation */
  orientation?: 'horizontal' | 'vertical';
}

/**
 * Zoom controls component
 * Provides zoom in, zoom out, fit view, and zoom percentage display
 */
const ZoomControls = memo(function ZoomControls({
  onFitView,
  showPercentage = true,
  className,
  orientation = 'horizontal',
}: ZoomControlsProps) {
  const vm = useZoomControls({ onFitView });
  const { t } = vm;

  const isVertical = orientation === 'vertical';

  return (
    <div
      role="toolbar"
      aria-label={t('zoom.controls')}
      className={cn(
        'flex items-center gap-1',
        isVertical && 'flex-col',
        className
      )}
    >
      {/* Zoom out */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={vm.handleZoomOut}
        title={t('zoom.zoomOutTitle')}
        aria-label={t('zoom.zoomOut')}
        disabled={!vm.canZoomOut}
      >
        {isVertical ? <Minus className="h-4 w-4" /> : <ZoomOut className="h-4 w-4" />}
      </Button>

      {/* Zoom percentage */}
      {showPercentage && (
        <button
          onClick={vm.handleResetZoom}
          className={cn(
            'min-w-[50px] rounded px-2 py-1 text-xs font-medium',
            'text-[var(--color-text-secondary)]',
            'hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]',
            'transition-colors'
          )}
          title={t('zoom.resetTitle')}
          aria-label={t('zoom.levelAriaLabel', { level: vm.zoomPercentage })}
        >
          {vm.zoomPercentage}%
        </button>
      )}

      {/* Zoom in */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={vm.handleZoomIn}
        title={t('zoom.zoomInTitle')}
        aria-label={t('zoom.zoomIn')}
        disabled={!vm.canZoomIn}
      >
        {isVertical ? <Plus className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
      </Button>

      {/* Fit view */}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={vm.handleFitView}
        title={t('zoom.fitViewTitle')}
        aria-label={t('zoom.fitView')}
        data-testid="toolbar-fitview-btn"
      >
        <Maximize2 className="h-4 w-4" />
      </Button>
    </div>
  );
});

export default ZoomControls;

/**
 * Zoom controls as a panel (for use outside toolbar)
 */
export const ZoomControlsPanel = memo(function ZoomControlsPanel({
  position = 'bottom-right',
  ...props
}: ZoomControlsProps & { position?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' }) {
  const positionClasses = {
    'bottom-left': 'bottom-4 left-4',
    'bottom-right': 'bottom-4 right-4',
    'top-left': 'top-4 left-4',
    'top-right': 'top-4 right-4',
  };

  return (
    <div
      className={cn(
        'absolute z-10 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl p-1 shadow-lg',
        positionClasses[position]
      )}
    >
      <ZoomControls orientation="vertical" {...props} />
    </div>
  );
});
