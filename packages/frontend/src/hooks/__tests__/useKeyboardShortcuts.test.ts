import { vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

// Mock @xyflow/react
vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    fitView: vi.fn(),
    setViewport: vi.fn(),
    getViewport: vi.fn().mockReturnValue({ x: 0, y: 0, zoom: 1 }),
    getNodes: vi.fn().mockReturnValue([]),
  }),
}));

// Mock the stores
const mockCanvasStore = {
  undo: vi.fn(),
  redo: vi.fn(),
  deleteElements: vi.fn(),
  restoreDeletedElements: vi.fn(),
  selectAll: vi.fn(),
  selectNodes: vi.fn(),
  duplicateNodes: vi.fn(),
  clearSelection: vi.fn(),
  applyHistoryEntry: vi.fn(),
  canUndo: true,
  canRedo: true,
  selectedNodeIds: ['node-1'],
  selectedEdgeIds: [],
};

const mockHistoryUndo = vi.fn();
const mockHistoryRedo = vi.fn();
const mockCanUndo = vi.fn().mockReturnValue(true);
const mockCanRedo = vi.fn().mockReturnValue(true);

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: Object.assign(
    vi.fn((selector?: (s: typeof mockCanvasStore) => unknown) => {
      if (typeof selector === 'function') {
        return selector(mockCanvasStore);
      }
      return mockCanvasStore;
    }),
    {
      getState: () => mockCanvasStore,
    },
  ),
  useCanvasActions: vi.fn(() => mockCanvasStore),
  useCanvasSelection: vi.fn(() => ({
    selectedNodeIds: mockCanvasStore.selectedNodeIds,
    selectedEdgeIds: mockCanvasStore.selectedEdgeIds,
    selectNodes: mockCanvasStore.selectNodes,
    selectAll: mockCanvasStore.selectAll,
    clearSelection: mockCanvasStore.clearSelection,
  })),
}));

vi.mock('@/store/historyStore', () => ({
  useHistoryStore: vi.fn(() => ({
    undo: mockHistoryUndo,
    redo: mockHistoryRedo,
    canUndo: mockCanUndo,
    canRedo: mockCanRedo,
  })),
}));

/**
 * useKeyboardShortcuts Hook Tests
 */
describe('useKeyboardShortcuts', () => {
  let keydownHandler: ((e: KeyboardEvent) => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCanUndo.mockReturnValue(true);
    mockCanRedo.mockReturnValue(true);
    mockHistoryUndo.mockReturnValue({ description: 'undo action', type: 'node:create', data: {} });
    mockHistoryRedo.mockReturnValue({ description: 'redo action', type: 'node:create', data: {} });

    // Capture event listener
    vi.spyOn(document, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'keydown') {
        keydownHandler = handler as (e: KeyboardEvent) => void;
      }
    });

    vi.spyOn(document, 'removeEventListener').mockImplementation(() => {});
  });

  afterEach(() => {
    keydownHandler = null;
  });

  const simulateKeyPress = (key: string, options: Partial<KeyboardEvent> = {}) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });

    Object.defineProperty(event, 'ctrlKey', { value: options.ctrlKey || false });
    Object.defineProperty(event, 'metaKey', { value: options.metaKey || false });
    Object.defineProperty(event, 'shiftKey', { value: options.shiftKey || false });

    if (keydownHandler) {
      keydownHandler(event);
    }

    return event;
  };

  describe('Undo shortcut (Ctrl+Z)', () => {
    it('should trigger undo on Ctrl+Z', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('z', { ctrlKey: true });
      });

      expect(mockHistoryUndo).toHaveBeenCalled();
      expect(mockCanvasStore.applyHistoryEntry).toHaveBeenCalled();
    });

    it('should trigger undo on Cmd+Z (Mac)', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('z', { metaKey: true });
      });

      expect(mockHistoryUndo).toHaveBeenCalled();
      expect(mockCanvasStore.applyHistoryEntry).toHaveBeenCalled();
    });
  });

  describe('Redo shortcut (Ctrl+Shift+Z)', () => {
    it('should trigger redo on Ctrl+Shift+Z', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('z', { ctrlKey: true, shiftKey: true });
      });

      expect(mockHistoryRedo).toHaveBeenCalled();
      expect(mockCanvasStore.applyHistoryEntry).toHaveBeenCalled();
    });

    it('should trigger redo on Ctrl+Y', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('y', { ctrlKey: true });
      });

      expect(mockHistoryRedo).toHaveBeenCalled();
      expect(mockCanvasStore.applyHistoryEntry).toHaveBeenCalled();
    });
  });

  describe('Delete shortcut', () => {
    it('should delete selected nodes on Delete key', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('Delete');
      });

      expect(mockCanvasStore.deleteElements).toHaveBeenCalledWith(['node-1'], []);
    });

    it('should delete selected nodes on Backspace key', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('Backspace');
      });

      expect(mockCanvasStore.deleteElements).toHaveBeenCalledWith(['node-1'], []);
    });
  });

  describe('Select All shortcut (Ctrl+A)', () => {
    it('should select all on Ctrl+A', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');
      const onSelectAll = vi.fn();

      renderHook(() => useKeyboardShortcuts({ enabled: true, onSelectAll }));

      act(() => {
        simulateKeyPress('a', { ctrlKey: true });
      });

      expect(onSelectAll).toHaveBeenCalled();
    });
  });

  describe('Duplicate shortcut (Ctrl+D)', () => {
    it('should duplicate selected nodes on Ctrl+D', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');
      const onDuplicate = vi.fn();

      renderHook(() => useKeyboardShortcuts({ enabled: true, onDuplicate }));

      act(() => {
        simulateKeyPress('d', { ctrlKey: true });
      });

      expect(onDuplicate).toHaveBeenCalled();
    });
  });

  describe('Escape shortcut', () => {
    it('should clear selection on Escape', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      act(() => {
        simulateKeyPress('Escape');
      });

      expect(mockCanvasStore.clearSelection).toHaveBeenCalled();
    });
  });

  describe('Disabled state', () => {
    it('should not trigger shortcuts when disabled', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: false }));

      act(() => {
        simulateKeyPress('z', { ctrlKey: true });
      });

      expect(mockHistoryUndo).not.toHaveBeenCalled();
    });
  });

  describe('Input focus handling', () => {
    it('should not trigger shortcuts when typing in input', async () => {
      const { useKeyboardShortcuts } = await import('../useKeyboardShortcuts');

      renderHook(() => useKeyboardShortcuts({ enabled: true }));

      // Create and focus an input element
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();

      const event = new KeyboardEvent('keydown', {
        key: 'z',
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, 'ctrlKey', { value: true });
      Object.defineProperty(event, 'target', { value: input });

      if (keydownHandler) {
        keydownHandler(event);
      }

      // Should not trigger undo when typing in input
      expect(mockHistoryUndo).not.toHaveBeenCalled();

      document.body.removeChild(input);
    });
  });
});
