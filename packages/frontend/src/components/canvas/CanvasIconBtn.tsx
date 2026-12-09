/**
 * CanvasIconBtn — 캔버스 UI 공유 아이콘 버튼
 * #175 툴바 UI 통일 | #204 Radix Tooltip 지원
 *
 * size variants:
 *   sm  — h-9 w-9 rounded-lg        (MobileUtilityBar 스타일, icon h-4 w-4)
 *   md  — h-11 min-w-[44px] rounded-xl  (MobileNodeBar 스타일, icon h-5 w-5, flex-col 지원)
 *   fab — h-10 w-10 rounded-full     (NodePalette FAB 스타일, icon h-4 w-4)
 */

import * as Tooltip from '@radix-ui/react-tooltip';
import type { CanvasIconButtonSize } from '@/lib/constants/ui-dimensions';
import { cn } from '@/lib/utils';
import { useCanvasIconBtn } from './useCanvasIconBtn';

type ButtonNativeProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'onClick' | 'disabled' | 'title' | 'children' | 'className' | 'type' | 'aria-label'
>;

export interface CanvasIconBtnProps extends ButtonNativeProps {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  /** Show Radix tooltip instead of native title attr */
  tooltip?: boolean;
  children: React.ReactNode;
  className?: string;
  size?: CanvasIconButtonSize;
}

export function CanvasIconBtn({
  onClick,
  active = false,
  disabled = false,
  title,
  tooltip = false,
  children,
  className,
  size = 'sm',
  ...rest
}: CanvasIconBtnProps) {
  const { btnClassName, titleAttr } = useCanvasIconBtn({
    active,
    disabled,
    title,
    tooltip,
    className,
    size,
  });

  const btn = (
    <button
      type="button"
      title={titleAttr}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={btnClassName}
      {...rest}
    >
      {children}
    </button>
  );

  if (!tooltip) return btn;

  return (
    <Tooltip.Root delayDuration={300}>
      <Tooltip.Trigger asChild>{btn}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={8}
          className={cn(
            'z-[60] rounded-lg px-2.5 py-1.5 text-xs font-medium',
            'bg-[var(--color-text-primary)] text-[var(--color-surface)]',
            'shadow-lg shadow-black/20',
            'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          {title}
          <Tooltip.Arrow className="fill-[var(--color-text-primary)]" width={10} height={5} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export default CanvasIconBtn;
