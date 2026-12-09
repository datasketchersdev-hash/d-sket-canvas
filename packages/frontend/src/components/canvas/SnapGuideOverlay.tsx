import { memo } from 'react';
import type { GuideLine } from '../../hooks/useSnapGuide';
import { useSnapGuideOverlay } from '../../hooks/useSnapGuideOverlay';

interface SnapGuideOverlayProps {
  guides: GuideLine[];
}

/**
 * Snap guide line colors use CSS custom properties so they remain visible
 * on both light and dark backgrounds.
 *
 * --snap-guide-center : rose/red  — defined in globals.css
 * --snap-guide-edge   : blue      — defined in globals.css
 */
function SnapGuideOverlayInner({ guides }: SnapGuideOverlayProps) {
  const { visible, lines } = useSnapGuideOverlay(guides);

  if (!visible) return null;

  return (
    <svg
      className="pointer-events-none absolute inset-0 z-50 overflow-visible"
      style={{ width: '100%', height: '100%' }}
    >
      {lines.map((line) => (
        <line
          key={line.key}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          stroke={line.stroke}
          strokeWidth={1}
          strokeDasharray={line.strokeDasharray}
          opacity={0.85}
        />
      ))}
    </svg>
  );
}

export const SnapGuideOverlay = memo(SnapGuideOverlayInner);
