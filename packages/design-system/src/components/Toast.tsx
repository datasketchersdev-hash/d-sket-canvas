/**
 * Toast Component — Radix UI Toast primitive 기반 래퍼.
 *
 * 큐 관리는 호출 측(예: useToastVM)이 담당하고, 이 컴포넌트는 단일 토스트의
 * 시각 표현과 Provider/Viewport 래퍼만 제공한다.
 */

import type * as React from 'react';
import * as ToastPrimitive from '@radix-ui/react-toast';
import { AlertCircle, AlertTriangle, X } from 'lucide-react';

import { Button } from './Button';
import { cn } from '../utils/cn';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: ToastVariant;
  title: string;
  message?: string;
  /** 자동 해제까지의 ms. 기본 5000. 0 이하이면 자동 해제 비활성. */
  duration?: number;
  /** 인라인 액션 버튼(#1023, 예: Undo). 클릭 시 토스트는 즉시 닫힘. */
  action?: ToastAction;
  /** 접근성: 닫기 버튼의 aria-label. */
  closeLabel?: string;
}

const cardClassName =
  'pointer-events-auto w-full min-w-0 rounded-2xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2.5 text-[color:var(--color-text-primary)] shadow-lg sm:px-4 sm:py-3';

export interface ToastCardProps {
  title: React.ReactNode;
  message?: React.ReactNode;
  variant?: ToastVariant;
  action?: ToastAction;
  onClose?: () => void;
  closeLabel?: string;
  leadingIcon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  role?: React.AriaRole;
  'aria-live'?: React.AriaAttributes['aria-live'];
}

function ToastContent({
  title, message, variant, action, onClose, closeLabel = 'Close', leadingIcon, children, radix,
}: ToastCardProps & { radix?: boolean }) {
  const Title = radix ? ToastPrimitive.Title : 'p';
  const Description = radix ? ToastPrimitive.Description : 'p';
  const icon = leadingIcon ?? (
    variant === 'warning' ? <AlertTriangle className="size-4 text-warning-600 dark:text-warning-400" /> :
    variant === 'error' ? <AlertCircle className="size-4 text-error-600 dark:text-error-400" /> : null
  );
  const actionButton = action && (
    <Button
      variant="outline"
      size="sm"
      type="button"
      className="h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-xs sm:min-h-8 sm:text-sm [&>span]:block [&>span]:[overflow-wrap:anywhere]"
      onClick={radix ? undefined : action.onClick}
    >
      {action.label}
    </Button>
  );
  const Close = radix ? ToastPrimitive.Close : 'button';

  return (
    <>
      <div className="flex items-center gap-2 sm:gap-3">
        {icon && <span aria-hidden="true" className="shrink-0">{icon}</span>}
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <Title className="text-sm font-semibold leading-snug">{title}</Title>
          {message != null && (
            <Description className="mt-1 text-sm leading-snug text-[color:var(--color-text-secondary)]">
              {message}
            </Description>
          )}
        </div>
        {actionButton && (
          <div className="max-w-[40%] shrink-0">
            {radix && action ? (
              <ToastPrimitive.Action asChild altText={action.label} onClick={action.onClick}>
                {actionButton}
              </ToastPrimitive.Action>
            ) : actionButton}
          </div>
        )}
        {(radix || onClose) && (
          <Close
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-[color:var(--color-text-secondary)] transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:[outline-color:var(--color-button-focus)] sm:size-8"
          >
            <X aria-hidden="true" className="size-4" />
          </Close>
        )}
      </div>
      {children}
    </>
  );
}

/** The same card for notifications with a lifecycle managed by the feature. */
export function ToastCard({ className, role, 'aria-live': live, ...content }: ToastCardProps) {
  return (
    <div className={cn(cardClassName, className)} role={role} aria-live={live}>
      <ToastContent {...content} />
    </div>
  );
}

export function Toast({
  open,
  onOpenChange,
  variant,
  title,
  message,
  duration = 5000,
  action,
  closeLabel = 'Close',
}: ToastProps) {
  return (
    <ToastPrimitive.Root
      open={open}
      onOpenChange={onOpenChange}
      duration={duration > 0 ? duration : Number.POSITIVE_INFINITY}
      style={{ touchAction: 'pan-y' }}
      className={cn(
        cardClassName,
        'motion-safe:data-[state=open]:animate-fade-in motion-safe:data-[state=closed]:animate-fade-out',
        'data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)]',
        'data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-transform',
        'data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=end]:transition-transform',
      )}
    >
      <ToastContent radix {...{ title, message, variant, action, closeLabel }} />
    </ToastPrimitive.Root>
  );
}

export interface ToastViewportProps
  extends React.ComponentPropsWithoutRef<typeof ToastPrimitive.Viewport> {
  inFlow?: boolean;
}

export function ToastViewport({ className, inFlow, ...props }: ToastViewportProps) {
  return (
    <ToastPrimitive.Viewport
      className={cn(
        'flex flex-col gap-2 outline-none',
        inFlow ? 'w-full' : 'fixed bottom-4 right-4 z-50 max-w-md w-[calc(100vw-2rem)]',
        className,
      )}
      {...props}
    />
  );
}

export const ToastProvider = ToastPrimitive.Provider;

export default Toast;
