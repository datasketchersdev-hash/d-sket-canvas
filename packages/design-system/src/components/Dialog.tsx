/**
 * Dialog Component
 * Accessible modal dialog built on Radix UI Dialog primitive.
 *
 * 모바일(≤768px)에서는 자동으로 BottomSheet 패턴으로 전환됩니다.
 * 기존 Dialog 사용 코드 변경 없이 모바일 BottomSheet가 적용됩니다.
 */

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../utils/cn';
import { useSwipeDismiss } from '../hooks/useSwipeDismiss';

// ─── Re-exports ───────────────────────────────────────────────────────────────

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

// ─── useMediaQuery (internal) ────────────────────────────────────────────────

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = React.useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    mql.addEventListener('change', handler);
    setMatches(mql.matches);
    return () => mql.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

// ─── Constants ────────────────────────────────────────────────────────────────

// ─── Variant styles (#1287) ──────────────────────────────────────────────────

export type DialogVariant = 'default' | 'ai';

/** variant=ai: frosted-white + purple 8% glow + sparkle border */
const variantStyles: Record<DialogVariant, { desktop: string; mobile: string; overlay: string }> = {
  default: {
    desktop: 'border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl',
    mobile: 'bg-[var(--glass-bg-popup)] backdrop-blur-xl border-t border-[var(--glass-border)]',
    overlay: '',
  },
  ai: {
    desktop: [
      'border border-purple-200/30 dark:border-purple-500/20',
      'bg-white/80 dark:bg-zinc-900/80',
      'backdrop-blur-2xl backdrop-saturate-150',
      'shadow-[var(--shadow-dialog-glow)]',
      'ring-1 ring-purple-300/10 dark:ring-purple-500/10',
    ].join(' '),
    mobile: [
      'bg-white/85 dark:bg-zinc-900/85',
      'backdrop-blur-2xl backdrop-saturate-150',
      'border-t border-purple-200/30 dark:border-purple-500/20',
      'shadow-[var(--shadow-bottomsheet-glow)]',
    ].join(' '),
    overlay: 'bg-purple-950/5 dark:bg-purple-950/10',
  },
};

/** Desktop: centered modal max-width */
const sizeClasses: Record<string, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  full: 'max-w-[90vw]',
};

/** Mobile: bottom sheet max-height by size */
const mobileSizeClasses: Record<string, string> = {
  sm: 'max-h-[50dvh]',
  md: 'max-h-[70dvh]',
  lg: 'max-h-[80dvh]',
  xl: 'max-h-[85dvh]',
  full: 'max-h-[90dvh]',
};

// ─── DialogOverlay ────────────────────────────────────────────────────────────

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50',
      'data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out',
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

// ─── DialogContent props ──────────────────────────────────────────────────────

interface DialogContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  showCloseButton?: boolean;
  overlayClassName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  /**
   * #396: 외부 클릭 시 닫기 여부 (기본값 true)
   * 모바일 BottomSheet 모드에서는 backdrop 클릭으로 대체됩니다.
   */
  closeOnOutsideClick?: boolean;
  /**
   * #1287: 시각적 변형 — 'ai'는 frosted-white + purple glow
   */
  variant?: DialogVariant;
}

// ─── MobileSheetContent (internal) ───────────────────────────────────────────
//
// DialogPrimitive.Content에 bottom-sheet 스타일 + 스와이프 제스처를 합성.
// Radix가 제공하는 focus trap / aria-modal / ESC key 처리는 그대로 유지.
// 스와이프 dismiss → 내부 hidden DialogClose 버튼을 클릭해 Radix context로 전달.

interface MobileSheetContentProps {
  children: React.ReactNode;
  size: string;
  showCloseButton: boolean;
  variant: DialogVariant;
  /** Callback ref for the hidden DialogPrimitive.Close button — passed from DialogContent so
   *  the backdrop can call dismissRef.current?.click() without querySelector (#1067) */
  dismissRef: React.RefObject<HTMLButtonElement>;
  contentProps: Omit<React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    'ref' | 'children'>;
}

const MobileSheetContent = React.memo(React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  MobileSheetContentProps
>(function MobileSheetContent({
  children,
  size,
  showCloseButton,
  variant = 'default',
  dismissRef,
  contentProps,
}, ref) {
  const vStyles = variantStyles[variant];
  // Separate style/className from contentProps — merge className, ignore desktop style (transform)
  const { style: _desktopStyle, className: contentClassName, ...safeContentProps } = contentProps;

  // Body scroll lock while sheet is mounted
  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // #1068: Swipe-to-dismiss extracted to shared hook
  const { swipeY, isSwiping, sheetRef, handleTouchStart, handleTouchMove, handleTouchEnd } =
    useSwipeDismiss({ onDismiss: () => dismissRef.current?.click() });

  return (
    <DialogPrimitive.Content
      ref={(node) => {
        // Merge forwarded ref (for Radix) with our local sheetRef
        (sheetRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }
      }}
      className={cn(
        // Bottom-sheet positioning (overrides Radix default center)
        'fixed bottom-0 left-0 right-0 z-50 w-full',
        'flex flex-col rounded-t-2xl',
        vStyles.mobile, 'shadow-2xl',
        'focus:outline-none overflow-hidden',
        mobileSizeClasses[size] ?? mobileSizeClasses.md,
        // Radix data-state → sheet animation
        'data-[state=open]:animate-sheet-up data-[state=closed]:animate-sheet-down',
        // Disable CSS animation while user is actively swiping
        isSwiping && '[animation:none]',
        // Merge consumer className (e.g. overflow-y-auto) — strip position/transform classes
        contentClassName?.replace(/fixed|absolute|left-1\/2|top-1\/2|-translate-[xy]-1\/2|translate|max-w-\w+/g, ''),
      )}
      {...safeContentProps}
      style={{
        // Mobile BottomSheet: ignore desktop transforms (drag offset etc.)
        transform: swipeY > 0 ? `translateY(${swipeY}px)` : undefined,
        transition: !isSwiping && swipeY === 0 ? undefined : 'transform 200ms ease-in',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      // Suppress Radix outside-click dismiss — backdrop onClick handles this instead
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
    >
      {/* Grip touch area (24px, touch-action:none) */}
      <div
        className="flex flex-col items-center justify-center shrink-0 cursor-grab active:cursor-grabbing"
        style={{ height: 24, touchAction: 'none' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        aria-hidden="true"
      >
        <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
      </div>

      {/* Scrollable content area */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {children}
      </div>

      {/* Hidden Radix Close — triggered programmatically by swipe/backdrop */}
      <DialogPrimitive.Close
        ref={dismissRef}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Visible close button */}
      {showCloseButton && (
        <DialogPrimitive.Close
          className={cn(
            'absolute right-4 top-4 rounded-lg p-2',
            'hover:bg-[var(--color-hover)] transition-colors',
            'focus:outline-none'
          )}
          aria-label="Close"
        >
          <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  );
}));
MobileSheetContent.displayName = 'MobileSheetContent';

// ─── DialogContent ────────────────────────────────────────────────────────────

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(
  (
    {
      className,
      children,
      showCloseButton = true,
      overlayClassName,
      size = 'md',
      closeOnOutsideClick = true,
      variant = 'default',
      'aria-describedby': ariaDescribedBy,
      ...props
    },
    ref
  ) => {
    const isMobile = useMediaQuery('(max-width: 768px)');
    const vStyles = variantStyles[variant];
    // Keep a local ref so MobileSheetContent can attach it (Radix needs a DOM ref)
    const localRef = React.useRef<React.ElementRef<typeof DialogPrimitive.Content>>(null);
    const resolvedRef = (ref ??
      localRef) as React.RefObject<React.ElementRef<typeof DialogPrimitive.Content>>;
    // #1067: Shared dismiss ref — backdrop and MobileSheetContent both use this ref to
    // trigger the hidden Radix Close button (no querySelector needed)
    const dismissRef = React.useRef<HTMLButtonElement>(null) as React.RefObject<HTMLButtonElement>;

    // ── Mobile: Bottom Sheet ───────────────────────────────────────────────
    if (isMobile) {
      return (
        <DialogPortal>
          {/* Backdrop — transparent, tap to dismiss */}
          <DialogPrimitive.Overlay
            className={cn('fixed inset-0 z-50', vStyles.overlay, overlayClassName)}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                dismissRef.current?.click();
              }
            }}
          />
          <MobileSheetContent
            ref={resolvedRef}
            size={size}
            showCloseButton={showCloseButton}
            variant={variant}
            dismissRef={dismissRef}
            contentProps={{ ...props, 'aria-describedby': ariaDescribedBy }}
          >
            {children}
          </MobileSheetContent>
        </DialogPortal>
      );
    }

    // ── Desktop: centered modal (unchanged) ───────────────────────────────
    return (
      <DialogPortal>
        <DialogOverlay className={cn(vStyles.overlay, overlayClassName)} />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl shadow-xl',
            vStyles.desktop,
            'focus:outline-none max-h-[85vh] overflow-hidden flex flex-col',
            'data-[state=open]:animate-scale-in data-[state=closed]:animate-scale-out',
            sizeClasses[size],
            className
          )}
          onPointerDownOutside={(e) => {
            if (!closeOnOutsideClick) e.preventDefault();
          }}
          onInteractOutside={(e) => {
            if (!closeOnOutsideClick) e.preventDefault();
          }}
          {...(ariaDescribedBy ? { 'aria-describedby': ariaDescribedBy } : {})}
          {...props}
        >
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close
              className={cn(
                'absolute right-4 top-4 rounded-lg p-2',
                'hover:bg-[var(--color-hover)] transition-colors',
                'focus:outline-none'
              )}
              aria-label="Close"
            >
              <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    );
  }
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

// ─── Layout sub-components ────────────────────────────────────────────────────

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col gap-1.5 border-b border-[var(--glass-border)] px-6 py-4',
      className
    )}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex items-center justify-end gap-2 border-t border-[var(--glass-border)] px-6 py-4',
      className
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      'text-lg font-semibold text-[var(--color-text-primary)]',
      className
    )}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-[var(--color-text-secondary)]', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

const DialogBody = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex-1 overflow-y-auto p-6', className)} {...props} />
);
DialogBody.displayName = 'DialogBody';

// ─── Exports ──────────────────────────────────────────────────────────────────

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogBody,
};
export type { DialogContentProps };
