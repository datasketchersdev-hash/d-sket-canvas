/**
 * Import 슬라이스 — 캔버스 가져오기
 */

import { exportApi } from '@/lib/api/export';
import type { ImportOptions } from '@/types/export';
import type { ImportActions, SliceSet, SliceGet } from './types';

export function createImportSlice(set: SliceSet, _get: SliceGet): ImportActions {
  return {
    importFile: async (canvasId: string, file: File, options: ImportOptions) => {
      set({ isImporting: true, importProgress: 0, importError: null }, false, 'importFile/pending');

      let progressInterval: ReturnType<typeof setInterval> | null = null;

      try {
        progressInterval = setInterval(() => {
          set((state) => ({ importProgress: Math.min(state.importProgress + 15, 90) }));
        }, 150);

        const result = await exportApi.importFromFile(canvasId, file, options);

        clearInterval(progressInterval);
        progressInterval = null;

        set({ isImporting: false, importProgress: 100, lastImport: result }, false, 'importFile/fulfilled');
        return result;
      } catch (error) {
        if (progressInterval) clearInterval(progressInterval);
        const message = error instanceof Error ? error.message : 'Import failed';
        set({ isImporting: false, importProgress: 0, importError: message }, false, 'importFile/rejected');
        throw error;
      }
    },

    importJSON: async (canvasId: string, data: unknown, options: ImportOptions) => {
      set({ isImporting: true, importProgress: 0, importError: null }, false, 'importJSON/pending');

      try {
        const result = await exportApi.importFromJSON(canvasId, data, options);
        set({ isImporting: false, importProgress: 100, lastImport: result }, false, 'importJSON/fulfilled');
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Import failed';
        set({ isImporting: false, importProgress: 0, importError: message }, false, 'importJSON/rejected');
        throw error;
      }
    },

    clearImport: () => {
      set({ lastImport: null, importError: null, importProgress: 0 }, false, 'clearImport');
    },

    setImportProgress: (progress: number) => {
      set({ importProgress: progress }, false, 'setImportProgress');
    },
  };
}
