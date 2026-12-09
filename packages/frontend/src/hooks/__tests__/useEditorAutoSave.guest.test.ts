import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  useAutoSave: vi.fn(),
  useEditorLifecycle: vi.fn(),
  updateCanvas: vi.fn(),
  saveGuestCanvas: vi.fn(),
  invalidateQueries: vi.fn(),
  getState: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock('@/hooks/useAutoSave', () => ({
  useAutoSave: mocks.useAutoSave,
}));

vi.mock('@/hooks/useEditorLifecycle', () => ({
  useEditorLifecycle: mocks.useEditorLifecycle,
}));

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: {
    getState: mocks.getState,
  },
}));

vi.mock('@/lib/canvasPersistence', () => ({ saveVersionedCanvas: mocks.updateCanvas }));

vi.mock('@/lib/api/canvas', () => ({
  updateCanvas: mocks.updateCanvas,
}));

vi.mock('@/lib/guestCanvasStore', () => ({
  saveGuestCanvas: mocks.saveGuestCanvas,
}));

vi.mock('@/lib/api/constants', () => ({
  API_BASE_URL: 'http://api.test',
}));

import { useEditorAutoSave } from '@/hooks/useEditorAutoSave';

describe('useEditorAutoSave guest mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useAutoSave.mockReturnValue({ saveNow: vi.fn(), cancelSave: vi.fn() });
    mocks.getState.mockReturnValue({
      canvasName: 'Guest Canvas',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: { gridEnabled: true, snapToGrid: true, gridSize: 20 },
    });
  });

  it('persists guest changes locally', async () => {
    renderHook(() => useEditorAutoSave({
      canvasId: 'guest',
      isGuestMode: true,
      disconnectWs: undefined,
    }));

    const options = mocks.useAutoSave.mock.calls[0]?.[0];

    expect(options).toMatchObject({
      delay: 500,
      enabled: true,
    });

    await options.onSave();

    expect(mocks.saveGuestCanvas).toHaveBeenCalledWith({
      id: 'guest',
      name: 'Guest Canvas',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: { gridEnabled: true, snapToGrid: true, gridSize: 20 },
    });
    expect(mocks.updateCanvas).not.toHaveBeenCalled();
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
  });
});
