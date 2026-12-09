/**
 * Canvas Card Menu
 * Dropdown menu for canvas card operations on the Home page
 */

import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  ExternalLink,
  Pencil,
  Copy,
  FolderInput,
  Share2,
  Download,
  Trash2,
  MoreVertical,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';
import { useCanvasCardMenu } from './useCanvasCardMenu';
import { ShareDialog } from '@/components/sharing/ShareDialog';
import { ExportDialog } from '@/components/export/ExportDialog';
import { MoveFolderDialog } from '@/components/sidebar/MoveFolderDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogBody,
} from '@d-sket/design-system';
import { Button } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { AlertDialog } from '@d-sket/design-system';

// ============================================================================
// Types
// ============================================================================

export interface CanvasCardMenuProps {
  canvasId: string;
  canvasName: string;
  folderId?: string | null;
  className?: string;
}

// ============================================================================
// Menu Item Component
// ============================================================================

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
}

const MenuItem = memo(function MenuItem({
  icon,
  label,
  onClick,
  shortcut,
  destructive = false,
  disabled = false,
}: MenuItemProps) {
  return (
    <DropdownMenu.Item
      className={cn(
        'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
        destructive
          ? 'text-error-500 hover:bg-error-50 focus:bg-error-50 dark:hover:bg-error-500/10 dark:focus:bg-error-500/10'
          : 'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]',
        disabled && 'pointer-events-none opacity-50'
      )}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="flex h-4 w-4 items-center justify-center">{icon}</span>
      <span className="flex-1">{label}</span>
      {shortcut && (
        <span className="ml-auto text-xs text-[var(--color-text-tertiary)]">
          {shortcut}
        </span>
      )}
    </DropdownMenu.Item>
  );
});

// ============================================================================
// Rename Dialog Component
// ============================================================================

interface RenameDialogProps {
  isOpen: boolean;
  onClose: () => void;
  canvasId: string;
  currentName: string;
  onRename: (newName: string) => Promise<void>;
  isLoading: boolean;
}

const RenameDialog = memo(function RenameDialog({
  isOpen,
  onClose,
  currentName,
  onRename,
  isLoading,
}: RenameDialogProps) {
  const { t } = useTranslation('canvas');
  const [name, setName] = useState(currentName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && name !== currentName) {
      await onRename(name.trim());
    }
  };

  // Reset name when dialog opens
  const handleOpenChange = (open: boolean) => {
    if (open) {
      setName(currentName);
    } else {
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{t('rename.title')}</DialogTitle>
          <DialogDescription>
            {t('rename.description')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <DialogBody>
            <div className="space-y-2">
              <Label htmlFor="canvas-name">{t('rename.label')}</Label>
              <Input
                id="canvas-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('rename.placeholder')}
                autoFocus
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={isLoading}>
              {t('common:cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!name.trim() || name === currentName || isLoading}
              isLoading={isLoading}
            >
              {t('rename.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});

// DeleteDialog removed — now using AlertDialog

// ============================================================================
// Main Component
// ============================================================================

export const CanvasCardMenu = memo(function CanvasCardMenu({
  canvasId,
  canvasName,
  folderId = null,
  className,
}: CanvasCardMenuProps) {
  const {
    t,
    isMenuOpen,
    setIsMenuOpen,
    isRenameOpen,
    setIsRenameOpen,
    isShareOpen,
    setIsShareOpen,
    isExportOpen,
    setIsExportOpen,
    isMoveOpen,
    isDeleteOpen,
    setIsDeleteOpen,
    openRenameDialog,
    openShareDialog,
    openExportDialog,
    openMoveDialog,
    openDeleteDialog,
    duplicateMutation,
    renameMutation,
    deleteMutation,
    handleRenameSubmit,
    handleDeleteConfirm,
    handleMoveClose,
    handleOpen,
    handleOpenNewTab,
    handleDuplicate,
  } = useCanvasCardMenu({ canvasId, canvasName, folderId });

  return (
    <>
      <DropdownMenu.Root open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <DropdownMenu.Trigger asChild>
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className={cn(
              'rounded-lg p-1.5 opacity-0 transition-opacity',
              'bg-[var(--color-surface)] hover:bg-[var(--color-hover)]',
              'focus:outline-none',
              'group-hover:opacity-100',
              isMenuOpen && 'opacity-100',
              className
            )}
            aria-label={t('cardMenu.canvasOptions')}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className={cn(
              'min-w-[200px] overflow-hidden rounded-2xl border p-1',
              'bg-[var(--glass-bg-popup)] backdrop-blur-xl border-[var(--glass-border)] shadow-lg',
              'animate-in fade-in-0 zoom-in-95'
            )}
            sideOffset={5}
            align="end"
            style={{ zIndex: Z_INDEX.dropdown }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Open action */}
            <MenuItem
              icon={<ExternalLink className="h-4 w-4" />}
              label={t('cardMenu.open')}
              onClick={handleOpen}
            />
            <MenuItem
              icon={<ExternalLink className="h-4 w-4" />}
              label={t('cardMenu.openInNewTab')}
              onClick={handleOpenNewTab}
            />

            <DropdownMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Edit actions */}
            <MenuItem
              icon={<Pencil className="h-4 w-4" />}
              label={t('cardMenu.rename')}
              onClick={openRenameDialog}
              shortcut="F2"
            />
            <MenuItem
              icon={<Copy className="h-4 w-4" />}
              label={t('cardMenu.duplicate')}
              onClick={handleDuplicate}
              disabled={duplicateMutation.isPending}
            />

            <DropdownMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Organization actions */}
            <MenuItem
              icon={<FolderInput className="h-4 w-4" />}
              label={t('cardMenu.moveToFolder')}
              onClick={openMoveDialog}
            />
            <MenuItem
              icon={<Share2 className="h-4 w-4" />}
              label={t('cardMenu.share')}
              onClick={openShareDialog}
            />
            <MenuItem
              icon={<Download className="h-4 w-4" />}
              label={t('cardMenu.export')}
              onClick={openExportDialog}
            />

            <DropdownMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Destructive action */}
            <MenuItem
              icon={<Trash2 className="h-4 w-4" />}
              label={t('cardMenu.delete')}
              onClick={openDeleteDialog}
              destructive
            />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {/* Rename Dialog */}
      <RenameDialog
        isOpen={isRenameOpen}
        onClose={() => setIsRenameOpen(false)}
        canvasId={canvasId}
        currentName={canvasName}
        onRename={handleRenameSubmit}
        isLoading={renameMutation.isPending}
      />

      {/* Share Dialog */}
      <ShareDialog
        canvasId={canvasId}
        canvasName={canvasName}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
      />

      {/* Export Dialog */}
      <ExportDialog
        canvasId={canvasId}
        canvasName={canvasName}
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
      />

      {/* Move to Folder Dialog */}
      <MoveFolderDialog
        isOpen={isMoveOpen}
        onClose={handleMoveClose}
        itemId={canvasId}
        itemName={canvasName}
        itemType="canvas"
        currentParentId={folderId}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title={t('delete.title')}
        description={t('delete.description', { name: canvasName })}
        onConfirm={handleDeleteConfirm}
        confirmText={t('delete.confirm')}
        variant="danger"
        isLoading={deleteMutation.isPending}
      />
    </>
  );
});

export default CanvasCardMenu;
