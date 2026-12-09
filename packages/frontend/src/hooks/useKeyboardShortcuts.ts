import { useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useReactFlow } from '@xyflow/react';
import { useCanvasStore, useCanvasSelection } from '@/store/canvasStore';
import { useHistoryStore } from '@/store/historyStore';
import { toast } from '@/store/toastStore';
import type { CanvasNodeType } from '@/types';

interface KeyboardShortcutsOptions {
  /** Enable/disable all shortcuts */
  enabled?: boolean;
  /** Callback for adding a node */
  onAddNode?: (type: CanvasNodeType) => void;
  /** Callback for saving */
  onSave?: () => void;
  /** Callback for duplicating selection */
  onDuplicate?: () => void;
  /** Callback for selecting all */
  onSelectAll?: () => void;
  /** Callback for copying */
  onCopy?: () => void;
  /** Callback for pasting */
  onPaste?: () => void;
  /** Callback for cutting */
  onCut?: () => void;
  /** Callback after undo */
  onUndo?: (description: string | null) => void;
  /** Callback after redo */
  onRedo?: (description: string | null) => void;
  /** Callback for export */
  onExport?: () => void;
  /** Callback for import */
  onImport?: () => void;
  /**
   * Callback for opening command palette (Cmd+K / Ctrl+K).
   *
   * NOTE: This hook is the SOLE registration point for the Cmd+K shortcut.
   * Do NOT add a separate keydown listener for Cmd+K elsewhere (e.g. inside
   * CommandPalette.tsx or a useCommandPalette hook) — doing so causes the
   * palette to open and immediately close because toggle() fires twice.
   * See: #654
   */
  onCommandPalette?: () => void;
  /** #88: Callback for opening node search (Ctrl+F) */
  onSearch?: () => void;
  /** #1277: Callback for toggling DevDrawer (Cmd+Shift+D / Ctrl+Shift+D) */
  onDevDrawer?: () => void;
}

/**
 * Hook for handling canvas keyboard shortcuts
 *
 * Shortcuts:
 * - Delete/Backspace: Delete selected nodes/edges
 * - Ctrl+Z: Undo
 * - Ctrl+Y / Ctrl+Shift+Z: Redo
 * - Ctrl+S: Save
 * - Ctrl+A: Select all
 * - Ctrl+D: Duplicate selection
 * - Ctrl+C: Copy
 * - Ctrl+V: Paste
 * - Ctrl+X: Cut
 * - T: Add text node
 * - F: Add file node
 * - L: Add link node
 * - G: Add group node
 * - S: Add sticky note
 * - Y: Add YouTube embed
 * - +/-: Zoom in/out
 * - 0: Reset zoom
 * - F: Fit view
 * - Escape: Clear selection
 * - Ctrl+E: Export canvas
 * - Ctrl+I: Import canvas
 * - Ctrl+K: Open command palette
 *
 * @example
 * ```tsx
 * useKeyboardShortcuts({
 *   enabled: true,
 *   onAddNode: (type) => addNode(type),
 *   onSave: () => saveCanvas(),
 * });
 * ```
 */
export function useKeyboardShortcuts({
  enabled = true,
  onAddNode,
  onSave,
  onDuplicate,
  onSelectAll,
  onCopy,
  onPaste,
  onCut,
  onUndo,
  onRedo,
  onExport,
  onImport,
  onCommandPalette,
  onSearch,
  onDevDrawer,
}: KeyboardShortcutsOptions) {
  const { t } = useTranslation('editor');
  const { zoomIn, zoomOut, fitView, setViewport, getViewport, getNodes } = useReactFlow();
  const { selectedNodeIds, selectedEdgeIds, clearSelection } = useCanvasSelection();
  const deleteElements = useCanvasStore((s) => s.deleteElements);
  const restoreDeletedElements = useCanvasStore((s) => s.restoreDeletedElements);
  const applyHistoryEntry = useCanvasStore((s) => s.applyHistoryEntry);
  const { undo: historyUndo, redo: historyRedo, canUndo, canRedo } = useHistoryStore();

  // Track if an input element is focused
  const isInputFocused = useRef(false);

  /**
   * Check if the event target is an input element
   */
  const isInputElement = useCallback((target: EventTarget | null): boolean => {
    if (!target) return false;
    const element = target as HTMLElement;
    const tagName = element.tagName?.toLowerCase();
    return (
      tagName === 'input' ||
      tagName === 'textarea' ||
      element.isContentEditable ||
      element.closest('[contenteditable="true"]') !== null
    );
  }, []);

  /**
   * Handle keyboard shortcuts
   */
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;

      const { key, ctrlKey, metaKey, shiftKey } = event;
      const modKey = ctrlKey || metaKey;

      // Ctrl+S should always work, even in input fields
      if (key === 's' && modKey) {
        event.preventDefault();
        onSave?.();
        return;
      }

      // Cmd+K / Ctrl+K: Command Palette — always fires, even when an input is focused.
      // Single authoritative handler; see onCommandPalette JSDoc above (#654).
      if (key === 'k' && modKey) {
        event.preventDefault();
        onCommandPalette?.();
        return;
      }

      // #1277: Cmd+Shift+D / Ctrl+Shift+D: DevDrawer toggle
      if (key === 'd' && modKey && shiftKey) {
        event.preventDefault();
        onDevDrawer?.();
        return;
      }

      // #88: Cmd+F / Ctrl+F: Node search
      if (key === 'f' && modKey) {
        event.preventDefault();
        onSearch?.();
        return;
      }

      // Check if input is focused — skip other shortcuts
      if (isInputElement(event.target)) {
        isInputFocused.current = true;
        return;
      }
      isInputFocused.current = false;

      // Handle shortcuts
      switch (true) {
        // Delete selected
        case key === 'Delete' || key === 'Backspace':
          if (selectedNodeIds.length > 0 || selectedEdgeIds.length > 0) {
            event.preventDefault();
            const deletion = deleteElements(selectedNodeIds, selectedEdgeIds);
            if (!deletion) break;
            let restored = false;
            toast.info(
              t('itemsDeleted', { count: deletion.count }),
              undefined,
              {
                label: t('undo'),
                onClick: () => {
                  if (restored) return;
                  restored = true;
                  restoreDeletedElements(deletion);
                },
              },
            );
          }
          break;

        // Undo - use history store
        case key === 'z' && modKey && !shiftKey:
          event.preventDefault();
          if (canUndo()) {
            const entry = historyUndo();
            if (entry) {
              applyHistoryEntry(entry, 'undo');
              onUndo?.(entry.description);
            }
          }
          break;

        // Redo - use history store
        case key === 'y' && modKey:
        case key === 'z' && modKey && shiftKey:
          event.preventDefault();
          if (canRedo()) {
            const entry = historyRedo();
            if (entry) {
              applyHistoryEntry(entry, 'redo');
              onRedo?.(entry.description);
            }
          }
          break;

        // Save — handled above (before input focus check) so it always works

        // Select all
        case key === 'a' && modKey:
          event.preventDefault();
          if (onSelectAll) {
            onSelectAll();
          } else {
            // Default: select all nodes
            const allNodes = getNodes();
            useCanvasStore.getState().selectNodes(allNodes.map((n) => n.id));
          }
          break;

        // Duplicate
        case key === 'd' && modKey:
          event.preventDefault();
          onDuplicate?.();
          break;

        // Copy
        case key === 'c' && modKey:
          if (selectedNodeIds.length > 0) {
            event.preventDefault();
            onCopy?.();
          }
          break;

        // Paste
        case key === 'v' && modKey:
          event.preventDefault();
          onPaste?.();
          break;

        // Cut
        case key === 'x' && modKey:
          if (selectedNodeIds.length > 0) {
            event.preventDefault();
            onCut?.();
          }
          break;

        // Add text node
        case key === 't' && !modKey:
          event.preventDefault();
          onAddNode?.('text');
          break;

        // Add file node
        case key === 'f' && !modKey && !shiftKey:
          event.preventDefault();
          onAddNode?.('file');
          break;

        // Add link node
        case key === 'l' && !modKey:
          event.preventDefault();
          onAddNode?.('link');
          break;

        // Add group node
        case key === 'g' && !modKey:
          event.preventDefault();
          onAddNode?.('group');
          break;

        // Add sticky note
        case key === 's' && !modKey:
          event.preventDefault();
          onAddNode?.('sticky');
          break;

        // Add YouTube embed
        case key === 'y' && !modKey:
          event.preventDefault();
          onAddNode?.('embed');
          break;

        // Zoom in
        case key === '+' || key === '=':
          event.preventDefault();
          zoomIn({ duration: 200 });
          break;

        // Zoom out
        case key === '-' || key === '_':
          event.preventDefault();
          zoomOut({ duration: 200 });
          break;

        // Reset zoom
        case key === '0' && modKey: {
          event.preventDefault();
          const viewport = getViewport();
          setViewport({ ...viewport, zoom: 1 }, { duration: 200 });
          break;
        }

        // Fit view (Shift+F to avoid conflict with file node)
        case key === 'f' && shiftKey && !modKey:
          event.preventDefault();
          fitView({ padding: 0.2, duration: 300 });
          break;

        // Clear selection
        case key === 'Escape':
          event.preventDefault();
          clearSelection();
          break;

        // Export canvas (Ctrl+E)
        case key === 'e' && modKey:
          event.preventDefault();
          onExport?.();
          break;

        // Import canvas (Ctrl+I)
        case key === 'i' && modKey:
          event.preventDefault();
          onImport?.();
          break;

        default:
          // No matching shortcut
          break;
      }
    },
    [
      enabled,
      isInputElement,
      selectedNodeIds,
      selectedEdgeIds,
      deleteElements,
      restoreDeletedElements,
      historyUndo,
      historyRedo,
      canUndo,
      canRedo,
      applyHistoryEntry,
      onSave,
      onSelectAll,
      onDuplicate,
      onCopy,
      onPaste,
      onCut,
      onAddNode,
      onUndo,
      onRedo,
      onExport,
      onImport,
      onCommandPalette,
      onSearch,
      onDevDrawer,
      zoomIn,
      zoomOut,
      getViewport,
      setViewport,
      fitView,
      clearSelection,
      getNodes,
      t,
    ]
  );

  // Add event listener
  useEffect(() => {
    if (!enabled) return;

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, handleKeyDown]);

  return {
    /** Check if an input is currently focused */
    isInputFocused: isInputFocused.current,
  };
}

export default useKeyboardShortcuts;
