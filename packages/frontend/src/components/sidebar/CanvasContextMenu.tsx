/**
 * Canvas Context Menu
 * Right-click context menu for canvas operations in sidebar
 */

import { memo, type ReactNode } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import {
  Pencil,
  FolderInput,
  Trash2,
  Copy,
  Share2,
  ExternalLink,
  Download,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { AlertDialog } from '@d-sket/design-system';
import { MenuItem } from '@d-sket/design-system';
import { useCanvasContextMenu } from '@/hooks/useCanvasContextMenu';

// ============================================================================
// Types
// ============================================================================

export interface CanvasContextMenuProps {
  children: ReactNode;
  canvasId: string;
  canvasName: string;
  onRename?: () => void;
  onMove?: () => void;
  onDuplicate?: () => void;
  onShare?: () => void;
  onExport?: () => void;
  onOpenNewTab?: () => void;
  onDelete?: () => void;
}

// ============================================================================
// Main Component
// ============================================================================

export const CanvasContextMenu = memo(function CanvasContextMenu({
  children,
  canvasId: _canvasId,
  canvasName,
  onRename,
  onMove,
  onDuplicate,
  onShare,
  onExport,
  onOpenNewTab,
  onDelete,
}: CanvasContextMenuProps) {
  const vm = useCanvasContextMenu({ canvasName, onDelete });

  return (
    <>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            className={cn(
              'z-50 min-w-[200px] overflow-hidden rounded-2xl border p-1',
              'bg-[var(--glass-bg-popup)] backdrop-blur-xl border-[var(--glass-border)] shadow-xl',
              'animate-in fade-in-0 zoom-in-95'
            )}
          >
            {/* Open actions */}
            <MenuItem
              icon={<ExternalLink className="h-4 w-4" />}
              label="Open in New Tab"
              onClick={onOpenNewTab}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Edit actions */}
            <MenuItem
              icon={<Pencil className="h-4 w-4" />}
              label="Rename"
              onClick={onRename}
              shortcut="F2"
            />
            <MenuItem
              icon={<Copy className="h-4 w-4" />}
              label="Duplicate"
              onClick={onDuplicate}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Organization actions */}
            <MenuItem
              icon={<FolderInput className="h-4 w-4" />}
              label="Move to..."
              onClick={onMove}
            />
            <MenuItem
              icon={<Share2 className="h-4 w-4" />}
              label="Share"
              onClick={onShare}
            />
            <MenuItem
              icon={<Download className="h-4 w-4" />}
              label="Export"
              onClick={onExport}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Destructive actions */}
            <MenuItem
              icon={<Trash2 className="h-4 w-4" />}
              label="Delete"
              onClick={vm.handleDeleteClick}
              shortcut="Delete"
              destructive
            />
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      <AlertDialog
        open={vm.isDeleteDialogOpen}
        onOpenChange={vm.setIsDeleteDialogOpen}
        title="Delete Canvas"
        description={vm.deleteDescription}
        onConfirm={vm.handleDeleteConfirm}
        confirmText="Delete"
        variant="danger"
      />
    </>
  );
});

export default CanvasContextMenu;
