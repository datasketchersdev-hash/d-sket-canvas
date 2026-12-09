/**
 * useFolderTree — ViewModel for `<FolderTree>` (#1266, EPIC #1202 Phase 1)
 *
 * Absorbs the sidebar folder-tree state plumbing: i18n, navigation, the five
 * folder-store selectors, the fetch-on-mount effect with its abort flag, and
 * the keyboard navigation / selection handlers. The View becomes pure render.
 *
 * Naming note: there is also a *store selector* `useFolderTree` exported from
 * `@/store/folderStore` that returns the raw tree array. To avoid a name clash
 * inside this hook, the store selector is imported under the alias
 * `useFolderTreeSelector`. View files should import `useFolderTree` from
 * `@/hooks/useFolderTree`; other call sites that read the raw selector
 * (e.g. MoveFolderDialog) keep importing from `@/store/folderStore` and are
 * unaffected.
 *
 * Pure extraction — handler bodies, effect dependencies, and the i18n key
 * `error.failedToLoad` are preserved verbatim. Behavior diff vs. View = 0.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import {
  useFolderStore,
  useFolderTree as useFolderTreeSelector,
  useExpandedFolders,
  useSelectedFolderId,
  useSelectedCanvasId,
  useFolderLoading,
} from '@/store/folderStore';
import type { FolderTreeNode } from '@/types';
import { loggers } from '@/lib/logger';

export interface UseFolderTreeArgs {
  workspaceId: string;
  onFolderSelect?: (folderId: string | null) => void;
  onCanvasSelect?: (canvasId: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onDeleteCanvas?: (canvasId: string) => void;
}

export interface UseFolderTreeResult {
  t: ReturnType<typeof useTranslation<'common'>>['t'];
  tree: FolderTreeNode[];
  expandedFolders: Set<string>;
  selectedFolderId: string | null;
  selectedCanvasId: string | null;
  isLoading: boolean;
  fetchError: string | null;
  treeRef: React.RefObject<HTMLDivElement>;
  handleFolderSelect: (folderId: string | null) => void;
  handleCanvasSelect: (canvasId: string) => void;
  handleKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
}

export function useFolderTree({
  workspaceId,
  onFolderSelect,
  onCanvasSelect,
  onDeleteFolder,
  onDeleteCanvas,
}: UseFolderTreeArgs): UseFolderTreeResult {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const treeRef = useRef<HTMLDivElement>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const tree = useFolderTreeSelector();
  const expandedFolders = useExpandedFolders();
  const selectedFolderId = useSelectedFolderId();
  const selectedCanvasId = useSelectedCanvasId();
  const isLoading = useFolderLoading();
  const { setSelectedFolder, setSelectedCanvas, toggleExpanded, fetchTree } = useFolderStore();

  // Fetch tree on mount (workspaceId / fetchTree / t are the original deps).
  useEffect(() => {
    let isMounted = true;
    setFetchError(null);

    if (workspaceId) {
      const loadTree = async () => {
        try {
          await fetchTree(workspaceId);
        } catch (error) {
          if (isMounted) {
            loggers.api.error('Failed to fetch folder tree:', error);
            setFetchError(t('error.failedToLoad'));
          }
        }
      };
      loadTree();
    }

    return () => {
      isMounted = false;
    };
  }, [workspaceId, fetchTree, t]);

  const handleFolderSelect = useCallback(
    (folderId: string | null) => {
      setSelectedFolder(folderId);
      onFolderSelect?.(folderId);
    },
    [setSelectedFolder, onFolderSelect],
  );

  const handleCanvasSelect = useCallback(
    (canvasId: string) => {
      setSelectedCanvas(canvasId);
      onCanvasSelect?.(canvasId);
    },
    [setSelectedCanvas, onCanvasSelect],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const items = treeRef.current?.querySelectorAll('[data-tree-item]');
      if (!items || items.length === 0) return;

      const currentIndex = Array.from(items).findIndex(
        (item) => item === document.activeElement,
      );

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (currentIndex < items.length - 1) {
            (items[currentIndex + 1] as HTMLElement).focus();
          }
          break;

        case 'ArrowUp':
          e.preventDefault();
          if (currentIndex > 0) {
            (items[currentIndex - 1] as HTMLElement).focus();
          }
          break;

        case 'ArrowRight':
          e.preventDefault();
          if (selectedFolderId) {
            toggleExpanded(selectedFolderId);
          }
          break;

        case 'ArrowLeft':
          e.preventDefault();
          if (selectedFolderId) {
            toggleExpanded(selectedFolderId);
          }
          break;

        case 'Enter':
          e.preventDefault();
          if (selectedCanvasId) {
            navigate(`/canvas/${selectedCanvasId}`);
          } else if (selectedFolderId) {
            toggleExpanded(selectedFolderId);
          }
          break;

        case 'Delete':
          e.preventDefault();
          if (selectedCanvasId) {
            onDeleteCanvas?.(selectedCanvasId);
          } else if (selectedFolderId) {
            onDeleteFolder?.(selectedFolderId);
          }
          break;

        case 'F2':
          e.preventDefault();
          // Rename is handled by the context menu
          break;
      }
    },
    [
      selectedFolderId,
      selectedCanvasId,
      navigate,
      toggleExpanded,
      onDeleteCanvas,
      onDeleteFolder,
    ],
  );

  return {
    t,
    tree,
    expandedFolders,
    selectedFolderId,
    selectedCanvasId,
    isLoading,
    fetchError,
    treeRef,
    handleFolderSelect,
    handleCanvasSelect,
    handleKeyDown,
  };
}
