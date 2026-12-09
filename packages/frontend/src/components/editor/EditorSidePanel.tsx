import { type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';

export interface EditorSidePanelProps extends ComponentPropsWithoutRef<'aside'> {
  isOpen: boolean;
  children: ReactNode;
  widthClassName?: string;
}

export function EditorSidePanel({
  isOpen,
  children,
  className,
  widthClassName = 'w-full sm:w-[400px]',
  style,
  ...props
}: EditorSidePanelProps) {
  if (!isOpen) return null;

  return (
    <aside
      className={cn(
        'fixed bottom-0 right-0 top-14',
        widthClassName,
        'flex flex-col border-l border-[var(--glass-border)]',
        'bg-white/68 backdrop-blur-2xl shadow-xl dark:bg-zinc-950/62',
        'animate-in slide-in-from-right duration-300',
        className
      )}
      style={{ ...style, zIndex: Z_INDEX.panel }}
      {...props}
    >
      {children}
    </aside>
  );
}

export default EditorSidePanel;
