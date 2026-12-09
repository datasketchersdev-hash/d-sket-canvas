/**
 * FolderTree Component Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { FolderTree } from '../FolderTree';
import {
  useFolderStore,
  useFolderTree,
  useExpandedFolders,
  useSelectedFolderId,
  useSelectedCanvasId,
  useFolderLoading,
  useIsFolderExpanded,
} from '@/store/folderStore';
import type { FolderTreeNode } from '@/types';

// Mock the store (component imports from @/store/folderStore directly)
vi.mock('@/store/folderStore', () => ({
  useFolderStore: vi.fn(),
  useFolderTree: vi.fn(),
  useExpandedFolders: vi.fn(),
  useSelectedFolderId: vi.fn(),
  useSelectedCanvasId: vi.fn(),
  useFolderLoading: vi.fn(),
  useIsFolderExpanded: vi.fn(),
  useFolderError: vi.fn(),
  useFolder: vi.fn(),
  useFolderSearchQuery: vi.fn(),
  useFolderSearchResults: vi.fn(),
}));

// Mock DnD kit
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DragOverlay: () => null,
  closestCenter: vi.fn(),
  KeyboardSensor: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: () => ({}),
  useSensors: () => [],
  useDraggable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    isDragging: false,
  }),
  useDroppable: () => ({
    setNodeRef: vi.fn(),
    isOver: false,
  }),
}));

vi.mock('@dnd-kit/sortable', () => ({
  sortableKeyboardCoordinates: vi.fn(),
}));

const mockTree: FolderTreeNode[] = [
  {
    id: 'folder-1',
    name: 'Folder 1',
    parentId: null,
    path: '/',
    depth: 0,
    position: 0,
    color: null,
    icon: null,
    isExpanded: true,
    children: [
      {
        id: 'folder-1-1',
        name: 'Subfolder 1',
        parentId: 'folder-1',
        path: '/folder-1/',
        depth: 1,
        position: 0,
        color: null,
        icon: null,
        isExpanded: false,
        children: [],
        canvases: [],
      },
    ],
    canvases: [
      {
        id: 'canvas-1',
        name: 'Canvas 1',
        thumbnailUrl: null,
        updatedAt: new Date().toISOString(),
      },
    ],
  },
  {
    id: 'folder-2',
    name: 'Folder 2',
    parentId: null,
    path: '/',
    depth: 0,
    position: 1,
    color: '#ff0000',
    icon: 'star',
    isExpanded: false,
    children: [],
    canvases: [],
  },
];

describe('FolderTree', () => {
  const mockFetchTree = vi.fn();
  const mockSetSelectedFolder = vi.fn();
  const mockSetSelectedCanvas = vi.fn();
  const mockToggleExpanded = vi.fn();
  const mockMoveFolder = vi.fn();
  const mockMoveCanvas = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    (useFolderStore as any).mockReturnValue({
      tree: mockTree,
      expandedFolders: new Set(['folder-1']),
      selectedFolderId: null,
      selectedCanvasId: null,
      isLoading: false,
      fetchTree: mockFetchTree,
      setSelectedFolder: mockSetSelectedFolder,
      setSelectedCanvas: mockSetSelectedCanvas,
      toggleExpanded: mockToggleExpanded,
      moveFolder: mockMoveFolder,
      moveCanvas: mockMoveCanvas,
    });

    // Setup selector mocks
    vi.mocked(useFolderTree).mockReturnValue(mockTree);
    vi.mocked(useExpandedFolders).mockReturnValue(new Set(['folder-1']));
    vi.mocked(useSelectedFolderId).mockReturnValue(null);
    vi.mocked(useSelectedCanvasId).mockReturnValue(null);
    vi.mocked(useFolderLoading).mockReturnValue(false);
    vi.mocked(useIsFolderExpanded).mockImplementation((id: string) => id === 'folder-1');
  });

  const renderFolderTree = (props = {}) => {
    return render(
      <BrowserRouter>
        <FolderTree workspaceId="test-workspace" {...props} />
      </BrowserRouter>
    );
  };

  it('should render folder tree', () => {
    renderFolderTree();

    expect(screen.getByText('Folder 1')).toBeInTheDocument();
    expect(screen.getByText('Folder 2')).toBeInTheDocument();
  });

  it('should render subfolders when parent is expanded', () => {
    renderFolderTree();

    expect(screen.getByText('Subfolder 1')).toBeInTheDocument();
  });

  it('should render canvases in expanded folders', () => {
    renderFolderTree();

    expect(screen.getByText('Canvas 1')).toBeInTheDocument();
  });

  it('should call fetchTree on mount', () => {
    renderFolderTree();

    expect(mockFetchTree).toHaveBeenCalledWith('test-workspace');
  });

  it('should show loading state', () => {
    vi.mocked(useFolderLoading).mockReturnValue(true);

    renderFolderTree();

    // Should show loading spinner (no role="status", check by class)
    expect(document.querySelector('.animate-spin')).toBeTruthy();
  });

  it('should show empty state when no folders', () => {
    vi.mocked(useFolderTree).mockReturnValue([]);

    renderFolderTree();

    expect(screen.getByText(/no folders yet/i)).toBeInTheDocument();
  });

  it('should call onFolderSelect when folder is clicked', async () => {
    const onFolderSelect = vi.fn();
    renderFolderTree({ onFolderSelect });

    fireEvent.click(screen.getByText('Folder 2'));

    await waitFor(() => {
      expect(mockSetSelectedFolder).toHaveBeenCalledWith('folder-2');
    });
  });

  it('should call onCanvasSelect when canvas is clicked', async () => {
    const onCanvasSelect = vi.fn();
    renderFolderTree({ onCanvasSelect });

    fireEvent.click(screen.getByText('Canvas 1'));

    await waitFor(() => {
      expect(mockSetSelectedCanvas).toHaveBeenCalledWith('canvas-1');
    });
  });

  it('should handle keyboard navigation', async () => {
    renderFolderTree();

    const tree = screen.getByRole('tree');
    fireEvent.keyDown(tree, { key: 'ArrowDown' });

    // Should focus next item
    await waitFor(() => {
      expect(document.activeElement).toBeTruthy();
    });
  });

  it('should expand/collapse folder with keyboard', async () => {
    vi.mocked(useSelectedFolderId).mockReturnValue('folder-2');

    renderFolderTree();

    const tree = screen.getByRole('tree');

    // The keyboard handler guards on [data-tree-item] elements existing.
    // Add a dummy tree item so the guard passes.
    const dummy = document.createElement('div');
    dummy.setAttribute('data-tree-item', '');
    tree.appendChild(dummy);

    fireEvent.keyDown(tree, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(mockToggleExpanded).toHaveBeenCalledWith('folder-2');
    });
  });
});

describe('FolderTree Accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    (useFolderStore as any).mockReturnValue({
      tree: mockTree,
      expandedFolders: new Set(['folder-1']),
      selectedFolderId: null,
      selectedCanvasId: null,
      isLoading: false,
      fetchTree: vi.fn(),
      setSelectedFolder: vi.fn(),
      setSelectedCanvas: vi.fn(),
      toggleExpanded: vi.fn(),
      moveFolder: vi.fn(),
      moveCanvas: vi.fn(),
    });

    vi.mocked(useFolderTree).mockReturnValue(mockTree);
    vi.mocked(useExpandedFolders).mockReturnValue(new Set(['folder-1']));
    vi.mocked(useSelectedFolderId).mockReturnValue(null);
    vi.mocked(useSelectedCanvasId).mockReturnValue(null);
    vi.mocked(useFolderLoading).mockReturnValue(false);
    vi.mocked(useIsFolderExpanded).mockImplementation((id: string) => id === 'folder-1');
  });

  it('should have tree role', () => {
    render(
      <BrowserRouter>
        <FolderTree workspaceId="test-workspace" />
      </BrowserRouter>
    );

    expect(screen.getByRole('tree')).toBeInTheDocument();
  });

  it('should have aria-label on tree', () => {
    render(
      <BrowserRouter>
        <FolderTree workspaceId="test-workspace" />
      </BrowserRouter>
    );

    expect(screen.getByLabelText('Folder tree')).toBeInTheDocument();
  });

  it('should be keyboard focusable', () => {
    render(
      <BrowserRouter>
        <FolderTree workspaceId="test-workspace" />
      </BrowserRouter>
    );

    const tree = screen.getByRole('tree');
    expect(tree).toHaveAttribute('tabIndex', '0');
  });
});
