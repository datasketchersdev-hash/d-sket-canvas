/**
 * useZoomControls — ViewModel for `<ZoomControls>` (#1255, EPIC #1202 Phase 1)
 *
 * Encapsulates the React Flow viewport interactions and i18n the View needs:
 * zoom-in / zoom-out / fit-view / reset-zoom (with their original durations
 * and padding), the rounded zoom percentage, and the can-zoom boundary flags
 * derived from React Flow's transform store.
 *
 * Pure extraction — handler durations (200ms), fit-view padding/duration
 * (0.2 / 300ms) and the 10–400% boundary are preserved verbatim from the
 * pre-refactor component. Behavior diff vs. View = 0.
 */
import { useCallback } from 'react';
import { useReactFlow, useStore } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

export interface UseZoomControlsArgs {
  /** Optional fit-view override. When provided, replaces the internal `fitView({padding:0.2,duration:300})` call. */
  onFitView?: () => void;
}

export interface UseZoomControlsResult {
  t: ReturnType<typeof useTranslation<'canvas'>>['t'];
  /** Current zoom rounded to integer percent (e.g. 100 for 1.0x). */
  zoomPercentage: number;
  /** False when `zoomPercentage <= 10` — used to disable the zoom-out button. */
  canZoomOut: boolean;
  /** False when `zoomPercentage >= 400` — used to disable the zoom-in button. */
  canZoomIn: boolean;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleFitView: () => void;
  handleResetZoom: () => void;
}

export function useZoomControls({ onFitView }: UseZoomControlsArgs = {}): UseZoomControlsResult {
  const { t } = useTranslation('canvas');
  const { zoomIn, zoomOut, fitView, setViewport, getViewport } = useReactFlow();

  const zoom = useStore((state) => state.transform[2]);
  const zoomPercentage = Math.round(zoom * 100);

  const handleZoomIn = useCallback(() => {
    zoomIn({ duration: 200 });
  }, [zoomIn]);

  const handleZoomOut = useCallback(() => {
    zoomOut({ duration: 200 });
  }, [zoomOut]);

  const handleFitView = useCallback(() => {
    if (onFitView) {
      onFitView();
    } else {
      fitView({ padding: 0.2, duration: 300 });
    }
  }, [fitView, onFitView]);

  const handleResetZoom = useCallback(() => {
    const viewport = getViewport();
    setViewport({ ...viewport, zoom: 1 }, { duration: 200 });
  }, [getViewport, setViewport]);

  return {
    t,
    zoomPercentage,
    canZoomOut: zoomPercentage > 10,
    canZoomIn: zoomPercentage < 400,
    handleZoomIn,
    handleZoomOut,
    handleFitView,
    handleResetZoom,
  };
}
