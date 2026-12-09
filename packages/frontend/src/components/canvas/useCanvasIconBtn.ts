import { useMemo } from 'react';
import { CANVAS_ICON_BUTTON_SIZE_CLASSES, type CanvasIconButtonSize } from '@/lib/constants/ui-dimensions';
import { cn } from '@/lib/utils';

export function useCanvasIconBtn({
  active,
  disabled,
  title,
  tooltip,
  className,
  size,
}: {
  active: boolean;
  disabled: boolean;
  title: string;
  tooltip: boolean;
  className?: string;
  size: CanvasIconButtonSize;
}) {
  const btnClassName = useMemo(
    () =>
      cn(
        'flex items-center justify-center transition-all active:scale-95',
        CANVAS_ICON_BUTTON_SIZE_CLASSES[size],
        active
          ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
          : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text-primary)]',
        disabled && 'cursor-not-allowed opacity-40',
        className,
      ),
    [size, active, disabled, className],
  );

  const titleAttr = tooltip ? undefined : title;

  return { btnClassName, titleAttr };
}
