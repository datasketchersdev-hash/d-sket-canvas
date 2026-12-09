import { useState, useCallback, useRef, useEffect } from 'react';
import type { MouseEvent } from 'react';
import type { useReactFlow } from '@xyflow/react';

import { useCanvasMeta } from '@/store/canvasStore';
import { getCanvas } from '@/lib/api/canvas';
import { loggers } from '@/lib/logger';

const log = loggers.editor;

interface UseImportPositionOptions {
  canvasId: string | undefined;
  fitView: ReturnType<typeof useReactFlow>['fitView'];
  screenToFlowPosition: ReturnType<typeof useReactFlow>['screenToFlowPosition'];
  onImportDialogOpen: () => void;
  onImportDialogClose: () => void;
}

interface UseImportPositionReturn {
  importPositionMode: boolean;
  importPosition: { x: number; y: number } | null;
  handleSelectImportPosition: () => void;
  handleCancelImportPosition: () => void;
  handleCanvasClickForPosition: (event: MouseEvent) => void;
  handleImportComplete: (nodesImported: number, edgesImported: number) => Promise<void>;
}

/**
 * REFACTOR-EDITOR-002: import 위치 선택 모드 훅
 * - 클릭 위치 지정 → import 다이얼로그에 positionOffset 전달
 * - import 완료 후 캔버스 데이터 리로드 + fitView
 */
export function useImportPosition({
  canvasId,
  fitView,
  screenToFlowPosition,
  onImportDialogOpen,
  onImportDialogClose,
}: UseImportPositionOptions): UseImportPositionReturn {
  const { setCanvas } = useCanvasMeta();
  const [importPositionMode, setImportPositionMode] = useState(false);
  const [importPosition, setImportPosition] = useState<{ x: number; y: number } | null>(null);
  // #694: track pending timers/fetches for cleanup on unmount
  const fitViewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (fitViewTimerRef.current !== null) {
        clearTimeout(fitViewTimerRef.current);
      }
    };
  }, []);

  const handleSelectImportPosition = useCallback(() => {
    onImportDialogClose();
    setImportPositionMode(true);
  }, [onImportDialogClose]);

  const handleCancelImportPosition = useCallback(() => {
    setImportPositionMode(false);
    onImportDialogOpen();
  }, [onImportDialogOpen]);

  const handleCanvasClickForPosition = useCallback(
    (event: MouseEvent) => {
      if (!importPositionMode) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      setImportPosition(position);
      setImportPositionMode(false);
      onImportDialogOpen();
    },
    [importPositionMode, screenToFlowPosition, onImportDialogOpen],
  );

  const handleImportComplete = useCallback(
    async (nodesImported: number, edgesImported: number) => {
      log.info(`Import completed: ${nodesImported} nodes, ${edgesImported} edges`);

      // Reload canvas data from server to reflect imported content
      if (canvasId) {
        try {
          const canvas = await getCanvas(canvasId);
          if (!isMountedRef.current) return;
          setCanvas(
            canvas.id,
            canvas.name,
            canvas.nodes,
            canvas.edges,
            canvas.viewport,
            canvas.settings,
          );
        } catch (err) {
          log.error('Failed to reload canvas after import:', err);
        }
      }

      // Fit view to show imported content
      fitViewTimerRef.current = setTimeout(() => {
        fitViewTimerRef.current = null;
        fitView({ padding: 0.2, duration: 500, maxZoom: 1 });
      }, 100);

      // Clear import position after successful import
      setImportPosition(null);
    },
    [canvasId, setCanvas, fitView],
  );

  return {
    importPositionMode,
    importPosition,
    handleSelectImportPosition,
    handleCancelImportPosition,
    handleCanvasClickForPosition,
    handleImportComplete,
  };
}
