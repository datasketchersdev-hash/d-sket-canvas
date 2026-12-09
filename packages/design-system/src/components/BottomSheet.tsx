/**
 * BottomSheet — 모바일 Bottom Sheet 컴포넌트
 *
 * Dialog와 독립적으로 사용 가능한 standalone 컴포넌트.
 * Dialog.tsx의 모바일 모드에서는 DialogContent 내부에서 별도 통합.
 *
 * 특징:
 * - 아래에서 위로 슬라이드 애니메이션 (open 300ms ease-out, close 200ms ease-in)
 * - 상단 grip bar + 24px 터치 영역
 * - 스와이프 다운 dismiss (threshold 150px / 40% 또는 velocity 0.5px/ms 초과)
 * - 스와이프 snap-back
 * - safe-area-inset-bottom padding
 * - backdrop 클릭 dismiss
 * - body scroll lock
 * - ESC key dismiss
 * - focus trap (Tab / Shift+Tab)
 * - aria-modal, role="dialog"
 * - 다크모드 대응
 * - size prop → max-height 연동
 */

import * as React from 'react';
import ReactDOM from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../utils/cn';
import { useSwipeDismiss } from '../hooks/useSwipeDismiss';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// ─── Variant styles (#1287) ──────────────────────────────────────────────────

export type BottomSheetVariant = 'default' | 'ai';

const bsVariantStyles: Record<BottomSheetVariant, { sheet: string; backdrop: string }> = {
  default: {
    sheet: 'bg-[var(--color-surface)] border-t border-[var(--glass-border)]',
    backdrop: 'bg-black/50',
  },
  ai: {
    sheet: [
      'bg-white/85 dark:bg-zinc-900/85',
      'backdrop-blur-2xl backdrop-saturate-150',
      'border-t border-purple-200/30 dark:border-purple-500/20',
      'shadow-[var(--shadow-bottomsheet-glow)]',
    ].join(' '),
    backdrop: 'bg-purple-950/5 dark:bg-purple-950/10',
  },
};

/** size → max-height (dvh 단위) */
const sizeMaxHeight: Record<string, string> = {
  sm: 'max-h-[50dvh]',
  md: 'max-h-[70dvh]',
  lg: 'max-h-[80dvh]',
  xl: 'max-h-[85dvh]',
  full: 'max-h-[90dvh]',
};

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BottomSheetProps {
  /** 열림/닫힘 상태 */
  open: boolean;
  /** 닫기 콜백 (onOpenChange(false) 역할) */
  onClose: () => void;
  children: React.ReactNode;
  /** 초기 max-height 제어 (sm 50dvh → full 90dvh) */
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  /** 우측 상단 X 버튼 표시 여부 */
  showCloseButton?: boolean;
  /** #1287: 시각적 변형 — 'ai'는 frosted-white + purple glow */
  variant?: BottomSheetVariant;
  /** 접근성: dialog label */
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
  className?: string;
}

export type BottomSheetHeaderProps = React.HTMLAttributes<HTMLDivElement>;
export type BottomSheetBodyProps = React.HTMLAttributes<HTMLDivElement>;
export type BottomSheetFooterProps = React.HTMLAttributes<HTMLDivElement>;

// ─── Sub-components ───────────────────────────────────────────────────────────

export const BottomSheetHeader = ({ className, ...props }: BottomSheetHeaderProps) => (
  <div
    className={cn(
      'flex flex-col gap-1.5 border-b border-[var(--glass-border)] px-6 py-4',
      className
    )}
    {...props}
  />
);
BottomSheetHeader.displayName = 'BottomSheetHeader';

export const BottomSheetBody = ({ className, ...props }: BottomSheetBodyProps) => (
  <div className={cn('flex-1 overflow-y-auto p-6', className)} {...props} />
);
BottomSheetBody.displayName = 'BottomSheetBody';

export const BottomSheetFooter = ({ className, ...props }: BottomSheetFooterProps) => (
  <div
    className={cn(
      'flex items-center justify-end gap-2 border-t border-[var(--glass-border)] px-6 py-4',
      className
    )}
    {...props}
  />
);
BottomSheetFooter.displayName = 'BottomSheetFooter';

// ─── Main Component ───────────────────────────────────────────────────────────

export const BottomSheet = React.forwardRef<HTMLDivElement, BottomSheetProps>(
  function BottomSheet(
    {
      open,
      onClose,
      children,
      size = 'md',
      showCloseButton = true,
      variant = 'default',
      'aria-labelledby': ariaLabelledby,
      'aria-describedby': ariaDescribedby,
      className,
    },
    forwardedRef
  ) {
    // ── Animation state ────────────────────────────────────────────────────
    // isMounted: whether to render in the DOM
    // animIn:    whether to apply the enter class (false = off-screen)
    const [isMounted, setIsMounted] = React.useState(false);
    const [animIn, setAnimIn] = React.useState(false);

    React.useEffect(() => {
      if (open) {
        setIsMounted(true);
        // Two-frame delay so the enter animation plays from translateY(100%)
        const raf = requestAnimationFrame(() => {
          requestAnimationFrame(() => setAnimIn(true));
        });
        return () => cancelAnimationFrame(raf);
      } else if (isMounted) {
        // Trigger exit animation, then unmount after 200ms
        setAnimIn(false);
        const t = setTimeout(() => setIsMounted(false), 200);
        return () => clearTimeout(t);
      }
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    // Sheet ref — used for focus management, swipe height measurement, and ref merging
    const sheetRef = React.useRef<HTMLDivElement>(null);

    // Merge forwarded ref
    const setRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        (sheetRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) (forwardedRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      },
      [forwardedRef]
    );

    // ── Body scroll lock ───────────────────────────────────────────────────
    React.useEffect(() => {
      if (!isMounted) return;
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }, [isMounted]);

    // ── Focus management ───────────────────────────────────────────────────
    const prevFocusRef = React.useRef<HTMLElement | null>(null);

    React.useEffect(() => {
      if (!isMounted) return;
      // Save current focus
      prevFocusRef.current = document.activeElement as HTMLElement;
      // Focus first focusable element in sheet
      const t = setTimeout(() => {
        const focusable = sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
        focusable?.[0]?.focus();
      }, 50); // slight delay to let animation start
      return () => {
        clearTimeout(t);
        prevFocusRef.current?.focus();
      };
    }, [isMounted]);

    // ── Dismiss trigger ────────────────────────────────────────────────────
    const triggerClose = React.useCallback(() => {
      setAnimIn(false);
      const t = setTimeout(() => {
        setIsMounted(false);
        onClose();
      }, 200);
      return t;
    }, [onClose]);

    // #1068: Swipe-to-dismiss extracted to shared hook (passes sheetRef so hook reuses it)
    const { swipeY, isSwiping, handleTouchStart, handleTouchMove, handleTouchEnd } =
      useSwipeDismiss({ onDismiss: triggerClose, sheetRef });

    // ── ESC key + focus trap ───────────────────────────────────────────────
    React.useEffect(() => {
      if (!isMounted) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          triggerClose();
          return;
        }
        if (e.key === 'Tab' && sheetRef.current) {
          const focusable = Array.from(
            sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
          ).filter((el) => !el.closest('[aria-hidden="true"]'));
          if (focusable.length === 0) { e.preventDefault(); return; }
          const first = focusable[0]!;
          const last = focusable[focusable.length - 1]!;
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isMounted, triggerClose]);

    if (!isMounted) return null;

    return ReactDOM.createPortal(
      <>
        {/* ── Backdrop ─────────────────────────────────────────────────── */}
        <div
          className={cn(
            'fixed inset-0 z-50',
            bsVariantStyles[variant].backdrop,
            animIn ? 'animate-fade-in' : 'animate-fade-out'
          )}
          onClick={() => triggerClose()}
          aria-hidden="true"
        />

        {/* ── Sheet ────────────────────────────────────────────────────── */}
        <div
          ref={setRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={ariaLabelledby}
          aria-describedby={ariaDescribedby}
          className={cn(
            // Positioning
            'fixed bottom-0 left-0 right-0 z-50',
            // Layout
            'flex flex-col rounded-t-2xl',
            // Surface (#1287: variant-aware)
            bsVariantStyles[variant].sheet, 'shadow-2xl',
            // Focus
            'focus:outline-none',
            // Max height by size
            sizeMaxHeight[size],
            // Animation — enter/exit
            animIn ? 'animate-sheet-up' : 'animate-sheet-down',
            // During swipe: disable CSS animation so inline transform takes over
            isSwiping && '[animation:none]',
            className
          )}
          style={{
            // Swipe offset (inline transform overrides animation during gesture)
            transform: swipeY > 0 ? `translateY(${swipeY}px)` : undefined,
            // Transition for snap-back
            transition: !isSwiping && swipeY === 0 ? undefined : 'transform 200ms ease-in',
            // Safe area
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          {/* ── Grip touch area (24px height, touch-action:none) ──────── */}
          <div
            className="flex flex-col items-center justify-center shrink-0 cursor-grab active:cursor-grabbing"
            style={{ height: 24, touchAction: 'none' }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            aria-hidden="true"
          >
            {/* Grip bar: w-10 h-1 rounded-full */}
            <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
          </div>

          {children}

          {/* ── Close button ─────────────────────────────────────────── */}
          {showCloseButton && (
            <button
              type="button"
              className={cn(
                'absolute right-4 top-4 rounded-lg p-2',
                'hover:bg-[var(--color-hover)] transition-colors',
                'focus:outline-none'
              )}
              onClick={() => triggerClose()}
              aria-label="Close"
            >
              <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
            </button>
          )}
        </div>
      </>,
      document.body
    );
  }
);

BottomSheet.displayName = 'BottomSheet';
