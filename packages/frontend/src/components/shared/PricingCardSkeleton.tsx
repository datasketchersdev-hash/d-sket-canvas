/**
 * PricingCardSkeleton — animated loading placeholder for PricingCard
 */

import { memo } from 'react';
import { cn } from '@/lib/utils';

function Bone({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded bg-[var(--color-border)]',
        className
      )}
    />
  );
}

export const PricingCardSkeleton = memo(function PricingCardSkeleton({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border-2 border-[var(--color-border)] p-6',
        className
      )}
      aria-hidden="true"
    >
      {/* Icon */}
      <div className="mb-4 mx-auto">
        <Bone className="h-14 w-14 rounded-xl" />
      </div>

      {/* Plan name */}
      <Bone className="mx-auto mb-2 h-6 w-28" />
      {/* Description */}
      <Bone className="mx-auto mb-6 h-4 w-40" />

      {/* Price */}
      <Bone className="mx-auto mb-2 h-10 w-32" />
      <Bone className="mx-auto mb-6 h-4 w-44" />

      {/* Features */}
      <ul className="mb-6 flex-1 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="flex items-center gap-3">
            <Bone className="h-5 w-5 flex-shrink-0 rounded-full" />
            <Bone className="h-4 flex-1" />
          </li>
        ))}
      </ul>

      {/* CTA */}
      <Bone className="h-10 w-full rounded-lg" />
    </div>
  );
});

/**
 * Row of skeleton cards for pricing grid loading state.
 * @param count Number of skeleton cards to render (default 3)
 */
export function PricingSkeletonGrid({
  count = 3,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-6 md:grid-cols-3', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <PricingCardSkeleton key={i} />
      ))}
    </div>
  );
}

export default PricingCardSkeleton;
