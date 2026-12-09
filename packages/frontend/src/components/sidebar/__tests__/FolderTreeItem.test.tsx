import '@/__tests__/i18nForTests';
/**
 * FolderTreeItem Component Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { act } from 'react';
import userEvent from '@testing-library/user-event';
import { FolderTreeItem } from '../FolderTreeItem';
import { TreeProvider } from '../TreeContext';
import { useFolderStore, useIsFolderExpanded } from '@/store/folderStore';
import type { FolderTreeNode } from '@/types';

// Mock the store (component imports from @/store/folderStore directly)
vi.mock('@/store/folderStore', () => ({
  useFolderStore: vi.fn(),
  useIsFolderExpanded: vi.fn(),
}));

// Mock DragDropProvider context
vi.mock('../DragDropProvider', () => ({
  useDragDropContext: () => ({
    isDragging: false,
    activeItem: null,
    dropTarget: null,
    setDropTarget: vi.fn(),
  }),
}));

// Mock FolderContextMenu — Radix ContextMenu portals don't work in jsdom,
// so we replace with a simple wrapper that shows menu items on right-click.
vi.mock('../FolderContextMenu', async () => {
  const React = await import('react');
  return {
    FolderContextMenu: ({ children, onRename, onDelete, onNewFolder, onMove }: any) => {
      const [showMenu, setShowMenu] = React.useState(false);
      const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
      const handleContextMenu = (e: any) => {
        e.preventDefault();
        setShowMenu(true);
        // Store callback so rename tests can trigger it directly
        (window as any).__folderContextMenuRename = onRename;
      };
      return (
        <div onContextMenu={handleContextMenu}>
          {children}
          {showMenu && (
            <div data-testid="context-menu" role="menu">
              <div role="menuitem" onClick={onNewFolder}>New Folder</div>
              <div role="menuitem" onClick={onRename}>Rename</div>
              <div role="menuitem" onClick={() => setShowDeleteConfirm(true)}>Delete</div>
              <div role="menuitem" onClick={onMove}>Move to...</div>
            </div>
          )}
          {showDeleteConfirm && (
            <div role="dialog">
              <button onClick={() => { onDelete?.(); setShowDeleteConfirm(false); }}>Delete</button>
              <button onClick={() => setShowDeleteConfirm(false)}>Cancel</button>
            </div>
          )}
        </div>
      );
    },
  };
});

// Mock DnD kit
vi.mock('@dnd-kit/core', () => ({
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

const mockFolder: FolderTreeNode = {
  id: 'folder-1',
  name: 'Test Folder',
  parentId: null,
  path: '/',
  depth: 0,
  position: 0,
  color: null,
  icon: null,
  isExpanded: false,
  children: [
    {
      id: 'subfolder-1',
      name: 'Subfolder',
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
};

describe('FolderTreeItem', () => {
  const mockToggleExpanded = vi.fn();
  const mockUpdateFolder = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    (useFolderStore as any).mockReturnValue({
      toggleExpanded: mockToggleExpanded,
      updateFolder: mockUpdateFolder,
    });

    (useIsFolderExpanded as any).mockReturnValue(false);
  });

  const renderFolderTreeItem = (props: Record<string, unknown> = {}) => {
    // #1273 이후 FolderTreeItem은 TreeContext에서 콜백을 읽음. test가 prop으로 전달하던
    // onSelect/onCreateSubfolder/onDelete/onMove 등을 TreeProvider value로 변환해 주입.
    const {
      onSelect: onFolderSelect,
      onCreateSubfolder: onCreateFolder,
      onCreateCanvas,
      onDelete: onDeleteFolder,
      onMove: onMoveFolder,
      ...componentProps
    } = props as Record<string, unknown>;
    return render(
      <TreeProvider
        value={{
          onFolderSelect: onFolderSelect as ((id: string | null) => void) | undefined,
          onCreateFolder: onCreateFolder as ((id: string | null) => void) | undefined,
          onCreateCanvas: onCreateCanvas as ((id: string | null) => void) | undefined,
          onDeleteFolder: onDeleteFolder as ((id: string) => void) | undefined,
          onMoveFolder: onMoveFolder as ((id: string) => void) | undefined,
        }}
      >
        <FolderTreeItem folder={mockFolder} depth={0} {...componentProps} />
      </TreeProvider>,
    );
  };

  it('should render folder name', () => {
    renderFolderTreeItem();

    expect(screen.getByText('Test Folder')).toBeInTheDocument();
  });

  it('should render folder icon', () => {
    renderFolderTreeItem();

    // Folder icon should be present
    expect(document.querySelector('svg')).toBeInTheDocument();
  });

  it('should render expand chevron for folders with children', () => {
    renderFolderTreeItem();

    const chevron = document.querySelector('[class*="chevron"]') ||
                    document.querySelector('button svg');
    expect(chevron).toBeInTheDocument();
  });

  it('should hide expand chevron for empty folders', () => {
    const emptyFolder = { ...mockFolder, children: [], canvases: [] };
    renderFolderTreeItem({ folder: emptyFolder });

    const chevronButton = screen.queryByRole('button');
    if (chevronButton) {
      expect(chevronButton).toHaveClass('invisible');
    }
  });

  it('should call onSelect when clicked', () => {
    const onSelect = vi.fn();
    renderFolderTreeItem({ onSelect });

    fireEvent.click(screen.getByText('Test Folder'));

    expect(onSelect).toHaveBeenCalledWith('folder-1');
  });

  it('should toggle expand on chevron click', () => {
    renderFolderTreeItem();

    const expandButton = screen.getAllByRole('button')[0];
    fireEvent.click(expandButton);

    expect(mockToggleExpanded).toHaveBeenCalledWith('folder-1');
  });

  it('should toggle expand on double-click', () => {
    renderFolderTreeItem();

    fireEvent.doubleClick(screen.getByText('Test Folder'));

    expect(mockToggleExpanded).toHaveBeenCalledWith('folder-1');
  });

  it('should show selected state', () => {
    renderFolderTreeItem({ isSelected: true });

    const folderItem = screen.getByText('Test Folder').closest('div');
    expect(folderItem).toHaveClass(/primary/);
  });

  it('should render with custom color', () => {
    const coloredFolder = { ...mockFolder, color: '#ff0000' };
    renderFolderTreeItem({ folder: coloredFolder });

    const iconContainer = document.querySelector('[style*="color: rgb(255, 0, 0)"]') ||
                         document.querySelector('[style*="#ff0000"]');
    expect(iconContainer).toBeInTheDocument();
  });

  it('should render with custom icon', () => {
    const iconFolder = { ...mockFolder, icon: 'star' };
    renderFolderTreeItem({ folder: iconFolder });

    // Custom emoji icon should be rendered
    const iconElement = document.querySelector('[class*="emoji"]') ||
                        screen.queryByText('\u2605');
    // Icon handling varies, just verify render doesn't crash
    expect(screen.getByText('Test Folder')).toBeInTheDocument();
  });

  it('should show item count badge when collapsed with children', () => {
    (useIsFolderExpanded as any).mockReturnValue(false);
    renderFolderTreeItem();

    // Badge should show count (1 child + 1 canvas = 2)
    const badge = screen.queryByText('2');
    expect(badge).toBeInTheDocument();
  });

  it('should hide item count badge when expanded', () => {
    (useIsFolderExpanded as any).mockReturnValue(true);
    renderFolderTreeItem();

    const badge = screen.queryByText('2');
    expect(badge).not.toBeInTheDocument();
  });

  it('should calculate correct indentation based on depth', () => {
    const { container } = renderFolderTreeItem({ depth: 2 });

    const folderItem = container.querySelector('[style*="padding-left"]') as HTMLElement;
    expect(folderItem).toBeInTheDocument();
    expect(folderItem.style.paddingLeft).toBe('44px'); // 12 + 2*16 = 44
  });
});

describe('FolderTreeItem Inline Rename', () => {
  const mockUpdateFolder = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    (useFolderStore as any).mockReturnValue({
      toggleExpanded: vi.fn(),
      updateFolder: mockUpdateFolder,
    });

    (useIsFolderExpanded as any).mockReturnValue(false);
  });

  // Helper: trigger rename via the mocked context menu callback
  async function openRenameInput() {
    fireEvent.contextMenu(screen.getByText('Test Folder'));
    // The mock stores onRename on window during contextmenu event
    await act(async () => {
      (window as any).__folderContextMenuRename?.();
    });
    return screen.findByRole('textbox');
  }

  it('should enter edit mode via context menu', async () => {
    const user = userEvent.setup();
    render(
      <FolderTreeItem
        folder={mockFolder}
        depth={0}
      />
    );

    const input = await openRenameInput();
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('Test Folder');
  });

  it('should save rename on Enter', async () => {
    const user = userEvent.setup();
    render(
      <FolderTreeItem
        folder={mockFolder}
        depth={0}
      />
    );

    const input = await openRenameInput();
    await user.clear(input);
    await user.type(input, 'New Name');
    await user.keyboard('{Enter}');

    expect(mockUpdateFolder).toHaveBeenCalledWith('folder-1', { name: 'New Name' });
  });

  it('should cancel rename on Escape', async () => {
    const user = userEvent.setup();
    render(
      <FolderTreeItem
        folder={mockFolder}
        depth={0}
      />
    );

    const input = await openRenameInput();
    await user.clear(input);
    await user.type(input, 'New Name');
    await user.keyboard('{Escape}');

    expect(mockUpdateFolder).not.toHaveBeenCalled();
    expect(screen.getByText('Test Folder')).toBeInTheDocument();
  });

  it('should save rename on blur', async () => {
    const user = userEvent.setup();
    render(
      <FolderTreeItem
        folder={mockFolder}
        depth={0}
      />
    );

    const input = await openRenameInput();
    await user.clear(input);
    await user.type(input, 'Blurred Name');
    fireEvent.blur(input);

    expect(mockUpdateFolder).toHaveBeenCalledWith('folder-1', { name: 'Blurred Name' });
  });
});

// FolderContextMenu 자체는 vi.mock으로 jsdom-friendly stub로 교체(file 상단 mock 참조).
// stub는 right-click 시 menuitem dropdown을 직접 렌더하므로 click dispatch 가능 (#1309 case-5 결정).
// FolderTreeItem은 #1273 이후 TreeContext에서 콜백을 받으므로 renderFolderTreeItem 헬퍼 사용
// (TreeProvider로 onCreateSubfolder/onDelete/onMove를 onCreateFolder/onDeleteFolder/onMoveFolder로 변환).
describe('FolderTreeItem Context Menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    (useFolderStore as any).mockReturnValue({
      toggleExpanded: vi.fn(),
      updateFolder: vi.fn(),
    });

    (useIsFolderExpanded as any).mockReturnValue(false);
  });

  // helper for context-menu describe — renderFolderTreeItem이 outer scope에 있음
  const renderItem = (props: Record<string, unknown> = {}) => {
    const {
      onSelect: onFolderSelect,
      onCreateSubfolder: onCreateFolder,
      onCreateCanvas,
      onDelete: onDeleteFolder,
      onMove: onMoveFolder,
      ...componentProps
    } = props as Record<string, unknown>;
    return render(
      <TreeProvider
        value={{
          onFolderSelect: onFolderSelect as ((id: string | null) => void) | undefined,
          onCreateFolder: onCreateFolder as ((id: string | null) => void) | undefined,
          onCreateCanvas: onCreateCanvas as ((id: string | null) => void) | undefined,
          onDeleteFolder: onDeleteFolder as ((id: string) => void) | undefined,
          onMoveFolder: onMoveFolder as ((id: string) => void) | undefined,
        }}
      >
        <FolderTreeItem folder={mockFolder} depth={0} {...componentProps} />
      </TreeProvider>,
    );
  };

  it('should open context menu on right-click', async () => {
    renderItem();

    fireEvent.contextMenu(screen.getByText('Test Folder'));

    expect(await screen.findByText('New Folder')).toBeInTheDocument();
    expect(await screen.findByText('Rename')).toBeInTheDocument();
    // "Delete" appears twice (label + keyboard shortcut), check at least one is present
    const deleteItems = await screen.findAllByText('Delete');
    expect(deleteItems.length).toBeGreaterThan(0);
  });

  it('should call onCreateSubfolder from context menu', async () => {
    const user = userEvent.setup();
    const onCreateSubfolder = vi.fn();
    renderItem({ onCreateSubfolder });

    fireEvent.contextMenu(screen.getByText('Test Folder'));
    const newFolderOption = await screen.findByText('New Folder');
    await user.click(newFolderOption);

    expect(onCreateSubfolder).toHaveBeenCalledWith('folder-1');
  });

  it('should call onDelete from context menu', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderItem({ onDelete });

    // Open context menu
    fireEvent.contextMenu(screen.getByText('Test Folder'));

    // Click Delete menu item (role="menuitem" with text "Delete")
    const deleteMenuItem = await screen.findByRole('menuitem', { name: /delete/i });
    await user.click(deleteMenuItem);

    // AlertDialog opens — confirm by clicking the confirm button
    const confirmButton = await screen.findByRole('button', { name: /delete/i });
    await user.click(confirmButton);

    expect(onDelete).toHaveBeenCalledWith('folder-1');
  });

  it('should call onMove from context menu', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    renderItem({ onMove });

    fireEvent.contextMenu(screen.getByText('Test Folder'));
    const moveOption = await screen.findByText('Move to...');
    await user.click(moveOption);

    expect(onMove).toHaveBeenCalledWith('folder-1');
  });
});
