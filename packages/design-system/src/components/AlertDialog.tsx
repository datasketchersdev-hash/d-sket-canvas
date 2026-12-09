/**
 * AlertDialog Component
 * Reusable confirmation dialog built on Radix UI AlertDialog primitive
 */

import type * as React from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';

import { cn } from '../utils/cn';
import { Button } from './Button';

// ============================================================================
// Types
// ============================================================================

export interface AlertDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Called when the dialog open state changes */
  onOpenChange: (open: boolean) => void;
  /** Dialog title */
  title: string;
  /** Dialog description */
  description: string;
  /** Called when the user confirms */
  onConfirm: () => void | Promise<void>;
  /** Text for the confirm button */
  confirmText?: string;
  /** Text for the cancel button */
  cancelText?: string;
  /** Visual variant */
  variant?: 'danger' | 'warning';
  /** Whether the confirm action is loading */
  isLoading?: boolean;
  /** Children trigger element (optional) */
  children?: React.ReactNode;
}

// ============================================================================
// Component
// ============================================================================

export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'danger',
  isLoading = false,
  children,
}: AlertDialogProps) {
  const handleConfirm = async () => {
    await onConfirm();
  };

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {children && (
        <AlertDialogPrimitive.Trigger asChild>
          {children}
        </AlertDialogPrimitive.Trigger>
      )}
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50',
            'data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out'
          )}
        />
        <AlertDialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl',
            'focus:outline-none',
            'data-[state=open]:animate-scale-in data-[state=closed]:animate-scale-out'
          )}
        >
          <div className="flex flex-col gap-1.5 border-b border-[var(--glass-border)] px-6 py-4">
            <AlertDialogPrimitive.Title
              className="text-lg font-semibold text-[var(--color-text-primary)]"
            >
              {title}
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description
              className="text-sm text-[var(--color-text-secondary)]"
            >
              {description}
            </AlertDialogPrimitive.Description>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-[var(--glass-border)] px-6 py-4">
            <AlertDialogPrimitive.Cancel asChild>
              <Button variant="ghost" disabled={isLoading}>
                {cancelText}
              </Button>
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action asChild>
              <Button
                variant={variant === 'danger' ? 'destructive' : 'primary'}
                onClick={handleConfirm}
                isLoading={isLoading}
              >
                {confirmText}
              </Button>
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

export default AlertDialog;
