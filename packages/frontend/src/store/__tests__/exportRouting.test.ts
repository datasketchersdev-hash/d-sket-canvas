import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ server: vi.fn(), client: vi.fn(), dirty: false }));
vi.mock('@/lib/api/export', () => ({ exportApi: { exportCanvas: mocks.server } }));
vi.mock('@/lib/export-utils', () => ({ exportCanvasClientSide: mocks.client, cleanupBlobUrl: vi.fn() }));
vi.mock('@/lib/i18n', () => ({ default: { t: () => 'Save changes first.' } }));
vi.mock('@/store/canvasStore', () => ({ useCanvasStore: { getState: () => ({
  isDirty: mocks.dirty, nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, canvasName: 'Synthetic',
}) } }));
import { createExportSlice } from '../export/exportSlice';
import type { ExportFormat } from '@/types/export';

describe('export source and failure contract', () => {
  let state: any;
  let actions: ReturnType<typeof createExportSlice>;
  beforeEach(() => {
    vi.clearAllMocks(); mocks.dirty = false;
    state = { lastExport: null, exportProgress: 0 };
    const set = ((change: any) => Object.assign(state, typeof change === 'function' ? change(state) : change)) as any;
    actions = createExportSlice(set, (() => state) as any);
    mocks.server.mockResolvedValue({ url: 'https://example.invalid/diagram', filename: 'diagram' });
    mocks.client.mockResolvedValue({ url: 'blob:synthetic', filename: 'diagram' });
  });
  it.each(['png', 'pdf', 'svg', 'json'] as ExportFormat[])('uses full-diagram server export for saved %s', async format => {
    await actions.exportCanvas('saved-canvas', { format });
    expect(mocks.server).toHaveBeenCalledWith('saved-canvas', { format });
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it.each(['png', 'pdf', 'svg', 'json'] as ExportFormat[])('keeps guest %s export local', async format => {
    await actions.exportCanvas('guest', { format });
    expect(mocks.client).toHaveBeenCalled();
    expect(mocks.server).not.toHaveBeenCalled();
  });
  it('reports denied server export instead of a misleading local capture', async () => {
    mocks.server.mockRejectedValue(new Error('Access denied'));
    await expect(actions.exportCanvas('saved-canvas', { format: 'png' })).rejects.toThrow('Access denied');
    expect(mocks.client).not.toHaveBeenCalled();
    expect(state.exportError).toBe('Access denied');
    expect(state.isExporting).toBe(false);
  });
  it('does not export stale server data when the local canvas has unsaved edits', async () => {
    mocks.dirty = true;
    await expect(actions.exportCanvas('saved-canvas', { format: 'png' })).rejects.toThrow('Save changes first.');
    expect(mocks.server).not.toHaveBeenCalled();
    expect(mocks.client).not.toHaveBeenCalled();
  });
});
