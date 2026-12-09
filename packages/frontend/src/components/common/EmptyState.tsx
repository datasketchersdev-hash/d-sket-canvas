import type * as React from 'react';
import { type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  /** Lucide icon to display at the top */
  icon?: LucideIcon;
  /** Required heading text */
  title: string;
  /** Optional supporting text */
  description?: string;
  /** Optional action element (e.g. a Button) */
  action?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center py-16 text-center', className)}>
      {Icon && (
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--color-surface-elevated)]">
          <Icon className="h-8 w-8 text-[var(--color-text-tertiary)]" />
        </div>
      )}
      <h3 className="mb-1 text-base font-semibold text-[var(--color-text-primary)]">{title}</h3>
      {description && (
        <p className="mb-4 max-w-sm text-sm text-[var(--color-text-secondary)]">{description}</p>
      )}
      {action}
    </div>
  );
}
