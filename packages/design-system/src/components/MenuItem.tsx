/**
 * MenuItem — shared menu item components
 *
 * MenuItem: Radix ContextMenu.Item — for FolderContextMenu, CanvasContextMenu
 * NodeMenuItem: <button> variant — for NodeContextMenu (touch/pointer-down handling)
 *
 * #703: 4중 복제 제거 — inline MenuItem 정의를 이 파일로 통합
 */

import { memo } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { cn } from '../utils/cn';

export interface MenuItemProps {
  icon?: React.ReactNode;
  label: string;
  onClick?: () => void;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
}

export const MenuItem = memo(function MenuItem({
  icon,
  label,
  onClick,
  shortcut,
  destructive = false,
  disabled = false,
}: MenuItemProps) {
  return (
    <ContextMenu.Item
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
      {icon && (
        <span className="flex h-4 w-4 items-center justify-center">{icon}</span>
      )}
      <span className="flex-1">{label}</span>
      {shortcut && (
        <span className="ml-auto text-xs text-[var(--color-text-tertiary)]">
          {shortcut}
        </span>
      )}
    </ContextMenu.Item>
  );
});

export default MenuItem;

// ─── NodeMenuItem ─────────────────────────────────────────────────────────────
// <button> variant for NodeContextMenu — uses onPointerDown to prevent
// conflict with onClose firing after touchend.

export interface NodeMenuItemProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Trailing icon (e.g. sub-menu chevron) */
  trailingIcon?: React.ReactNode;
  /** Highlight as currently active/selected */
  active?: boolean;
}

export const NodeMenuItem = memo(function NodeMenuItem({
  icon,
  label,
  onClick,
  danger,
  trailingIcon,
  active,
}: NodeMenuItemProps) {
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-3 text-sm transition-colors',
        'text-left active:scale-[0.98]',
        danger
          ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
          : active
            ? 'bg-[var(--color-primary-50)] text-[var(--color-primary-600)] dark:bg-[var(--color-primary-950)]/40 dark:text-[var(--color-primary-400)]'
            : 'text-[var(--color-text-primary)] hover:bg-[var(--color-surface-elevated)]',
      )}
    >
      <span className="flex h-5 w-5 items-center justify-center">{icon}</span>
      <span className="flex-1">{label}</span>
      {trailingIcon && (
        <span className="flex h-4 w-4 items-center justify-center text-[var(--color-text-tertiary)]">
          {trailingIcon}
        </span>
      )}
    </button>
  );
});
