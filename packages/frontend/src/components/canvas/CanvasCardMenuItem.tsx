/**
 * CanvasCardMenuItem
 * CanvasCardMenu 드롭다운의 개별 메뉴 항목 컴포넌트
 */

import { memo } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

import { cn } from '@/lib/utils';

export interface CanvasCardMenuItemProps {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
}

export const CanvasCardMenuItem = memo(function CanvasCardMenuItem({
  icon,
  label,
  onClick,
  shortcut,
  destructive = false,
  disabled = false,
}: CanvasCardMenuItemProps) {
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
        <span className="ml-auto text-xs text-[var(--color-text-tertiary)]">{shortcut}</span>
      )}
    </DropdownMenu.Item>
  );
});

export default CanvasCardMenuItem;
