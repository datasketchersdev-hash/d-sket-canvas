/**
 * Export 슬라이스 — 캔버스 내보내기
 */

import i18n from '@/lib/i18n';
import { isGuestCanvasId } from '@/lib/guestCanvas';
import { exportApi } from '@/lib/api/export';
import { exportCanvasClientSide, cleanupBlobUrl } from '@/lib/export-utils';
import { useCanvasStore } from '@/store/canvasStore';
import type { ExportOptions, ExportResult } from '@/types/export';
import type { ExportActions, SliceSet, SliceGet } from './types';

export function createExportSlice(set: SliceSet, get: SliceGet): ExportActions {
  return {
    exportCanvas: async (canvasId: string, options: ExportOptions) => {
      set({ isExporting: true, exportProgress: 0, exportError: null }, false, 'exportCanvas/pending');

      let progressInterval: ReturnType<typeof setInterval> | null = null;

      try {
        progressInterval = setInterval(() => {
          set((state) => ({ exportProgress: Math.min(state.exportProgress + 10, 90) }));
        }, 200);

        let result: ExportResult;

        if (isGuestCanvasId(canvasId)) {
          const getCanvasData = () => {
            const s = useCanvasStore.getState();
            return { nodes: s.nodes, edges: s.edges, viewport: s.viewport };
          };
          result = await exportCanvasClientSide(options, getCanvasData);
          result.canvasId = canvasId;
          result.canvasName = useCanvasStore.getState().canvasName;
        } else {
          if (useCanvasStore.getState().isDirty) {
            throw new Error(i18n.t('canvas:exportDialog.saveBeforeExport'));
          }
          // Saved canvases use the validated full-diagram renderer, independent of viewport.
          result = await exportApi.exportCanvas(canvasId, options);
        }

        clearInterval(progressInterval);
        progressInterval = null;

        const prevExport = get().lastExport;
        if (prevExport?.url) cleanupBlobUrl(prevExport.url);

        set({ isExporting: false, exportProgress: 100, lastExport: result }, false, 'exportCanvas/fulfilled');
        return result;
      } catch (error) {
        if (progressInterval) clearInterval(progressInterval);
        const message = error instanceof Error ? error.message : 'Export failed';
        set({ isExporting: false, exportProgress: 0, exportError: message }, false, 'exportCanvas/rejected');
        throw error;
      }
    },

    clearExport: () => {
      const prevExport = get().lastExport;
      if (prevExport?.url) cleanupBlobUrl(prevExport.url);
      set({ lastExport: null, exportError: null, exportProgress: 0 }, false, 'clearExport');
    },

    setExportProgress: (progress: number) => {
      set({ exportProgress: progress }, false, 'setExportProgress');
    },
  };
}
