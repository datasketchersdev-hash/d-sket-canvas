/**
 * Folder Context Menu
 * Right-click context menu for folder operations
 */

import { memo, type ReactNode } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import {
  FolderPlus,
  FilePlus,
  Pencil,
  Palette,
  Smile,
  FolderInput,
  Trash2,
  Copy,
  ChevronRight,
} from 'lucide-react';

import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { FOLDER_COLORS, FOLDER_ICONS } from '@/types';
import { AlertDialog } from '@d-sket/design-system';
import { MenuItem } from '@d-sket/design-system';
import { useFolderContextMenu } from '@/hooks/useFolderContextMenu';

// ============================================================================
// Types
// ============================================================================

export interface FolderContextMenuProps {
  children: ReactNode;
  folderId: string;
  folderName: string;
  onNewFolder?: () => void;
  onNewCanvas?: () => void;
  onRename?: () => void;
  onColorChange?: (color: string | undefined) => void;
  onIconChange?: (icon: string | undefined) => void;
  onMove?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  currentColor?: string;
  currentIcon?: string;
}

// ============================================================================
// Color Picker Sub Menu
// ============================================================================

interface ColorPickerSubMenuProps {
  currentColor?: string;
  onColorChange?: (color: string | undefined) => void;
}

const ColorPickerSubMenu = memo(function ColorPickerSubMenu({
  currentColor,
  onColorChange,
}: ColorPickerSubMenuProps) {
  const { t } = useTranslation('home');
  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger
        className={cn(
          'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
          'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]'
        )}
      >
        <Palette className="h-4 w-4" />
        <span className="flex-1">{t('folderMenu.changeColor')}</span>
        <ChevronRight className="h-4 w-4" />
      </ContextMenu.SubTrigger>
      <ContextMenu.Portal>
        <ContextMenu.SubContent
          className={cn(
            'z-50 min-w-[160px] overflow-hidden rounded-xl border p-1',
            'bg-[var(--glass-bg-popup)] backdrop-blur-xl border-[var(--glass-border)] shadow-xl'
          )}
          sideOffset={2}
          alignOffset={-5}
        >
          {FOLDER_COLORS.map((color) => (
            <ContextMenu.Item
              key={color.id}
              className={cn(
                'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
                'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]'
              )}
              onClick={() => onColorChange?.(color.value)}
            >
              <span
                className={cn(
                  'h-4 w-4 rounded border',
                  color.value
                    ? 'border-transparent'
                    : 'border-[var(--color-border)]'
                )}
                style={{ backgroundColor: color.value || 'transparent' }}
              />
              <span>{color.name}</span>
              {currentColor === color.value && (
                <span className="ml-auto text-primary-500">&#10003;</span>
              )}
            </ContextMenu.Item>
          ))}
        </ContextMenu.SubContent>
      </ContextMenu.Portal>
    </ContextMenu.Sub>
  );
});

// ============================================================================
// Icon Picker Sub Menu
// ============================================================================

interface IconPickerSubMenuProps {
  currentIcon?: string;
  onIconChange?: (icon: string | undefined) => void;
}

const IconPickerSubMenu = memo(function IconPickerSubMenu({
  currentIcon,
  onIconChange,
}: IconPickerSubMenuProps) {
  const { t } = useTranslation('home');
  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger
        className={cn(
          'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
          'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]'
        )}
      >
        <Smile className="h-4 w-4" />
        <span className="flex-1">{t('folderMenu.changeIcon')}</span>
        <ChevronRight className="h-4 w-4" />
      </ContextMenu.SubTrigger>
      <ContextMenu.Portal>
        <ContextMenu.SubContent
          className={cn(
            'z-50 min-w-[160px] overflow-hidden rounded-xl border p-1',
            'bg-[var(--glass-bg-popup)] backdrop-blur-xl border-[var(--glass-border)] shadow-xl'
          )}
          sideOffset={2}
          alignOffset={-5}
        >
          {FOLDER_ICONS.map((icon) => (
            <ContextMenu.Item
              key={icon.id}
              className={cn(
                'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
                'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]'
              )}
              onClick={() => onIconChange?.(icon.value)}
            >
              <span className="flex h-4 w-4 items-center justify-center text-base">
                {getFolderIconEmoji(icon.value)}
              </span>
              <span>{icon.name}</span>
              {currentIcon === icon.value && (
                <span className="ml-auto text-primary-500">&#10003;</span>
              )}
            </ContextMenu.Item>
          ))}
        </ContextMenu.SubContent>
      </ContextMenu.Portal>
    </ContextMenu.Sub>
  );
});

/**
 * Get emoji for folder icon
 */
function getFolderIconEmoji(icon?: string): string {
  const iconMap: Record<string, string> = {
    star: '\u2605',
    heart: '\u2665',
    bookmark: '\u{1F516}',
    flag: '\u{1F6A9}',
    archive: '\u{1F4E6}',
    inbox: '\u{1F4E5}',
    briefcase: '\u{1F4BC}',
  };
  return icon ? iconMap[icon] || '\u{1F4C1}' : '\u{1F4C1}';
}

// ============================================================================
// Main Component
// ============================================================================

export const FolderContextMenu = memo(function FolderContextMenu({
  children,
  folderId: _folderId,
  folderName,
  onNewFolder,
  onNewCanvas,
  onRename,
  onColorChange,
  onIconChange,
  onMove,
  onDuplicate,
  onDelete,
  currentColor,
  currentIcon,
}: FolderContextMenuProps) {
  const {
    t,
    tCommon,
    isDeleteDialogOpen,
    setIsDeleteDialogOpen,
    handleDeleteClick,
    handleDeleteConfirm,
  } = useFolderContextMenu({ folderName, onDelete });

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
            {/* Create actions */}
            <MenuItem
              icon={<FolderPlus className="h-4 w-4" />}
              label={t('actions.newFolder')}
              onClick={onNewFolder}
              shortcut="Ctrl+Shift+N"
            />
            <MenuItem
              icon={<FilePlus className="h-4 w-4" />}
              label={t('actions.newCanvas')}
              onClick={onNewCanvas}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Edit actions */}
            <MenuItem
              icon={<Pencil className="h-4 w-4" />}
              label={tCommon('rename')}
              onClick={onRename}
              shortcut="F2"
            />

            <ColorPickerSubMenu
              currentColor={currentColor}
              onColorChange={onColorChange}
            />

            <IconPickerSubMenu
              currentIcon={currentIcon}
              onIconChange={onIconChange}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Organization actions */}
            <MenuItem
              icon={<FolderInput className="h-4 w-4" />}
              label={t('folderMenu.moveTo')}
              onClick={onMove}
            />
            <MenuItem
              icon={<Copy className="h-4 w-4" />}
              label={tCommon('duplicate')}
              onClick={onDuplicate}
            />

            <ContextMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />

            {/* Destructive actions */}
            <MenuItem
              icon={<Trash2 className="h-4 w-4" />}
              label={tCommon('delete')}
              onClick={handleDeleteClick}
              shortcut="Delete"
              destructive
            />
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        title={t('folderMenu.deleteTitle')}
        description={t('folderMenu.deleteDescription', { name: folderName })}
        onConfirm={handleDeleteConfirm}
        confirmText={tCommon('delete')}
        variant="danger"
      />
    </>
  );
});

export default FolderContextMenu;
