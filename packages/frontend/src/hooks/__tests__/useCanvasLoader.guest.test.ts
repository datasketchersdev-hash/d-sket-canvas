import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  setCanvas: vi.fn(),
  clearCanvas: vi.fn(),
  setLoading: vi.fn(),
  setLastSavedAt: vi.fn(),
  getCanvas: vi.fn(),
  translate: (key: string) => key,
  loadGuestCanvas: vi.fn(),
  beginPersistence: vi.fn(),
  endPersistence: vi.fn(),
  initializePersistence: vi.fn(),
  settings: {
    gridEnabled: true,
    showMinimap: false as boolean | undefined,
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock('react-i18next', async (loadActual) => ({
  ...await loadActual<typeof import('react-i18next')>(),
  useTranslation: () => ({ t: mocks.translate }),
}));

vi.mock('@/store/canvasStore', () => ({
  useCanvasMeta: () => ({
    setCanvas: mocks.setCanvas,
    clearCanvas: mocks.clearCanvas,
  }),
  useCanvasStatus: () => ({
    isLoading: false,
    setLoading: mocks.setLoading,
    setLastSavedAt: mocks.setLastSavedAt,
  }),
  useCanvasSettings: () => ({
    ...mocks.settings,
  }),
}));

vi.mock('@/lib/api/canvas', () => ({
  getCanvas: mocks.getCanvas,
}));

vi.mock('@/lib/guestCanvasStore', () => ({
  loadGuestCanvas: mocks.loadGuestCanvas,
}));

vi.mock('@/lib/canvasPersistence', () => ({
  beginCanvasPersistence: mocks.beginPersistence,
  endCanvasPersistence: mocks.endPersistence,
  initializeCanvasPersistence: mocks.initializePersistence,
}));

import { useCanvasLoader } from '@/hooks/useCanvasLoader';

describe('useCanvasLoader guest mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.beginPersistence.mockReturnValue({ canvasId: 'saved-canvas' });
    mocks.settings.gridEnabled = true;
    mocks.settings.showMinimap = false;
    mocks.loadGuestCanvas.mockResolvedValue({
      id: 'guest',
      name: 'Guest Canvas',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: { gridEnabled: true, snapToGrid: true, gridSize: 20 },
    });
  });

  it('loads guest canvas from local storage without calling the canvas API', async () => {
    const fitView = vi.fn();

    renderHook(() => useCanvasLoader({ canvasId: 'guest', fitView }));

    await waitFor(() => {
      expect(mocks.loadGuestCanvas).toHaveBeenCalledTimes(1);
      expect(mocks.setCanvas).toHaveBeenCalledWith(
        'guest',
        'Guest Canvas',
        [],
        [],
        { x: 0, y: 0, zoom: 1 },
        { gridEnabled: true, snapToGrid: true, gridSize: 20 },
      );
    });

    expect(mocks.getCanvas).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.setLoading).toHaveBeenLastCalledWith(false);
  });

  it('shows the persisted server timestamp after loading an existing canvas', async () => {
    const updatedAt = '2026-10-13T19:00:00.000Z';
    mocks.getCanvas.mockResolvedValue({
      id: 'saved-canvas', name: 'Saved canvas', nodes: [], edges: [],
      viewport: { x: 0, y: 0, zoom: 1 }, settings: {}, updatedAt,
    });
    const { unmount } = renderHook(() => useCanvasLoader({ canvasId: 'saved-canvas', fitView: vi.fn() }));
    await waitFor(() => expect(mocks.setLastSavedAt).toHaveBeenCalledWith(updatedAt));
    expect(mocks.beginPersistence).toHaveBeenCalledWith('saved-canvas');
    unmount();
    expect(mocks.endPersistence).toHaveBeenCalledWith({ canvasId: 'saved-canvas' });
  });

  it('keeps the minimap hidden by default when showMinimap is absent', () => {
    mocks.settings.showMinimap = undefined;
    const fitView = vi.fn();

    const { result } = renderHook(() => useCanvasLoader({ canvasId: 'guest', fitView }));

    expect(result.current.isMinimapVisible).toBe(false);
  });

  it('starts with the minimap hidden even when a saved setting is enabled', () => {
    mocks.settings.showMinimap = true;
    const fitView = vi.fn();

    const { result } = renderHook(() => useCanvasLoader({ canvasId: 'guest', fitView }));

    expect(result.current.isMinimapVisible).toBe(false);
  });
});
