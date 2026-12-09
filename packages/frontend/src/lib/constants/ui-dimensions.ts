export const CANVAS_ICON_BUTTON_SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-lg',
  md: 'h-11 min-w-[44px] rounded-xl px-1 flex-col gap-0.5 shrink-0',
  fab: 'h-10 w-10 rounded-full',
} as const;

export type CanvasIconButtonSize = keyof typeof CANVAS_ICON_BUTTON_SIZE_CLASSES;

export const CANVAS_ICON_SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
} as const;

export const CANVAS_UI_ANIMATION_CLASSES = {
  iconSwap: 'absolute inset-0 h-4 w-4 transition-all duration-200 ease-out',
  iconVisible: 'scale-100 opacity-100 rotate-0',
  iconHiddenLeft: 'scale-75 opacity-0 -rotate-12',
  iconHiddenRight: 'scale-75 opacity-0 rotate-12',
} as const;

export const EDITOR_PANEL_CLASSES = {
  sidePanelPosition: 'fixed bottom-0 right-0 top-14',
  header: 'flex items-center justify-between border-b border-[var(--glass-border)] px-4 py-3',
  title: 'text-lg font-semibold text-[var(--color-text-primary)]',
  icon: 'h-5 w-5 text-primary-500',
  countBadge: 'rounded-full bg-[var(--color-surface-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-tertiary)]',
  mobileBottomSheet: 'md:hidden fixed inset-x-0 bottom-0 top-auto translate-y-0 max-h-[55dvh] rounded-t-2xl rounded-b-none p-0',
} as const;