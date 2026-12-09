import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent } from '@storybook/test';

import { FolderTree } from './FolderTree';
import type { CanvasSummary } from '@/types';

/**
 * Note: FolderTree component expects folder data from a store.
 * The rootCanvases prop is used for canvases not in any folder.
 * In a real application, the folder structure would be managed
 * by the workspace store and populated via API calls.
 */

const mockRootCanvases: CanvasSummary[] = [
  {
    id: 'canvas-root-1',
    name: 'Quick Notes',
    thumbnailUrl: undefined,
    updatedAt: new Date('2024-01-20T16:00:00Z'),
  },
  {
    id: 'canvas-root-2',
    name: 'Brainstorm Session',
    thumbnailUrl: undefined,
    updatedAt: new Date('2024-01-19T10:00:00Z'),
  },
];

const meta: Meta<typeof FolderTree> = {
  title: 'Components/Sidebar/FolderTree',
  component: FolderTree,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A hierarchical tree view for organizing folders and canvases. Supports drag and drop, keyboard navigation, and context menus.',
      },
    },
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div className="w-72 h-[500px] border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    onFolderSelect: { action: 'folder-selected' },
    onCanvasSelect: { action: 'canvas-selected' },
    onCreateFolder: { action: 'create-folder' },
    onCreateCanvas: { action: 'create-canvas' },
    onDeleteFolder: { action: 'delete-folder' },
    onDeleteCanvas: { action: 'delete-canvas' },
    onMoveFolder: { action: 'move-folder' },
    onMoveCanvas: { action: 'move-canvas' },
    onDuplicateCanvas: { action: 'duplicate-canvas' },
    onShareCanvas: { action: 'share-canvas' },
    onExportCanvas: { action: 'export-canvas' },
    onRenameCanvas: { action: 'rename-canvas' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Default State (Note: Uses mock store, may need provider)
// ============================================================================

export const Default: Story = {
  args: {
    workspaceId: 'ws-1',
    rootCanvases: mockRootCanvases,
    onFolderSelect: (folderId: string | null) => console.log('Folder selected:', folderId),
    onCanvasSelect: (canvasId: string) => console.log('Canvas selected:', canvasId),
    onCreateFolder: (parentId: string | null) => console.log('Create folder in:', parentId),
    onCreateCanvas: (folderId: string | null) => console.log('Create canvas in:', folderId),
    onDeleteFolder: (folderId: string) => console.log('Delete folder:', folderId),
    onDeleteCanvas: (canvasId: string) => console.log('Delete canvas:', canvasId),
    onMoveFolder: (folderId: string) => console.log('Move folder:', folderId),
    onMoveCanvas: (canvasId: string) => console.log('Move canvas:', canvasId),
    onDuplicateCanvas: (canvasId: string) => console.log('Duplicate canvas:', canvasId),
    onShareCanvas: (canvasId: string) => console.log('Share canvas:', canvasId),
    onExportCanvas: (canvasId: string) => console.log('Export canvas:', canvasId),
    onRenameCanvas: (canvasId: string, newName: string) => console.log('Rename canvas:', canvasId, newName),
  },
};

// ============================================================================
// Empty State
// ============================================================================

export const Empty: Story = {
  args: {
    workspaceId: 'ws-empty',
    rootCanvases: [],
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows an empty state when there are no folders or canvases.',
      },
    },
  },
};

// ============================================================================
// With Root Canvases Only
// ============================================================================

export const RootCanvasesOnly: Story = {
  args: {
    workspaceId: 'ws-1',
    rootCanvases: [
      {
        id: 'canvas-1',
        name: 'My First Canvas',
        thumbnailUrl: undefined,
        updatedAt: new Date('2024-01-20T16:00:00Z'),
      },
      {
        id: 'canvas-2',
        name: 'Project Ideas',
        thumbnailUrl: undefined,
        updatedAt: new Date('2024-01-19T10:00:00Z'),
      },
      {
        id: 'canvas-3',
        name: 'Meeting Notes',
        thumbnailUrl: undefined,
        updatedAt: new Date('2024-01-18T09:00:00Z'),
      },
    ],
    onCanvasSelect: (canvasId: string) => console.log('Canvas selected:', canvasId),
  },
  parameters: {
    docs: {
      description: {
        story: 'Canvases that are not inside any folder are shown at the root level.',
      },
    },
  },
};

// ============================================================================
// Loading State
// ============================================================================

export const Loading: Story = {
  args: {
    workspaceId: 'ws-loading',
    rootCanvases: [],
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows a loading spinner while fetching folder tree data.',
      },
    },
  },
};

// ============================================================================
// Keyboard Navigation
// ============================================================================

export const KeyboardNavigation: Story = {
  args: {
    ...Default.args,
  },
  parameters: {
    docs: {
      description: {
        story: `
Keyboard shortcuts:
- Arrow Up/Down: Navigate between items
- Arrow Left: Collapse folder
- Arrow Right: Expand folder
- Enter: Open canvas or toggle folder
- Delete: Delete selected item
- F2: Rename selected item
        `,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Focus the tree
    const tree = canvas.getByRole('tree');
    tree.focus();

    // Navigate with arrow keys
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowRight}'); // Expand
    await userEvent.keyboard('{ArrowDown}');
  },
};

// ============================================================================
// Compact Mode
// ============================================================================

export const CompactView: Story = {
  decorators: [
    (Story) => (
      <div className="w-56 h-[400px] border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden">
        <Story />
      </div>
    ),
  ],
  args: {
    ...Default.args,
  },
  parameters: {
    docs: {
      description: {
        story: 'In a narrow sidebar, the tree adapts with truncated names.',
      },
    },
  },
};

// ============================================================================
// Full Height Demo
// ============================================================================

export const FullHeight: Story = {
  decorators: [
    (Story) => (
      <div className="w-72 h-[700px] border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--color-border)]">
          <h2 className="font-semibold text-[var(--color-text-primary)]">Files</h2>
        </div>
        {/* Tree */}
        <div className="flex-1 overflow-hidden">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    ...Default.args,
  },
};

// ============================================================================
// With Action Bar
// ============================================================================

export const WithActionBar: Story = {
  decorators: [
    (Story) => (
      <div className="w-72 h-[500px] border border-[var(--color-border)] rounded-lg bg-[var(--color-surface)] overflow-hidden flex flex-col">
        {/* Header with actions */}
        <div className="px-4 py-3 border-b border-[var(--color-border)] flex items-center justify-between">
          <h2 className="font-semibold text-[var(--color-text-primary)]">Files</h2>
          <div className="flex gap-1">
            <button
              className="p-1.5 rounded hover:bg-[var(--color-hover)]"
              aria-label="New Folder"
              title="New Folder"
            >
              <svg
                className="w-4 h-4 text-[var(--color-text-tertiary)]"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"
                />
              </svg>
            </button>
            <button
              className="p-1.5 rounded hover:bg-[var(--color-hover)]"
              aria-label="New Canvas"
              title="New Canvas"
            >
              <svg
                className="w-4 h-4 text-[var(--color-text-tertiary)]"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
            </button>
          </div>
        </div>
        {/* Tree */}
        <div className="flex-1 overflow-hidden">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    ...Default.args,
  },
};
