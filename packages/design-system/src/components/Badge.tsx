import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../utils/cn';

/**
 * Badge variants using design tokens.
 *
 * FE-BADGE: replaces 17+ ad-hoc inline badge patterns across the codebase.
 *
 * @example
 * ```tsx
 * <Badge>default</Badge>
 * <Badge variant="success">현재 플랜</Badge>
 * <Badge variant="warning">주의</Badge>
 * <Badge variant="solid-primary">NEW</Badge>
 * <Badge size="sm">소형</Badge>
 * ```
 */
const badgeVariants = cva(
  'inline-flex items-center gap-1 font-medium leading-none',
  {
    variants: {
      variant: {
        /** 기본 — primary tint (bg-primary-100) */
        primary:
          'rounded-full bg-primary-100 text-primary-600 dark:bg-primary-900 dark:text-primary-400',
        /** 성공 — success tint */
        success:
          'rounded-full bg-success-100 text-success-700 dark:bg-success-900 dark:text-success-300',
        /** 경고 — warning tint */
        warning:
          'rounded-full bg-warning-100 text-warning-700 dark:bg-warning-900 dark:text-warning-300',
        /** 오류 — error tint */
        error:
          'rounded-full bg-error-100 text-error-700 dark:bg-error-900 dark:text-error-300',
        /** 중립 — muted surface */
        neutral:
          'rounded-full bg-[var(--color-hover)] text-[var(--color-text-secondary)]',
        /** 아웃라인 — border only */
        outline:
          'rounded-full border border-[var(--color-border)] text-[var(--color-text-secondary)]',
        /** Solid — primary 강조 (흰 텍스트) */
        'solid-primary': 'rounded-full bg-primary-500 text-white',
        /** Solid — success 강조 (흰 텍스트) */
        'solid-success': 'rounded-full bg-success-500 text-white',
        /** Solid — error 강조 (흰 텍스트) */
        'solid-error': 'rounded-full bg-error-500 text-white',
        /** Solid — warning 강조 (흰 텍스트) */
        'solid-warning': 'rounded-full bg-warning-500 text-white',
      },
      size: {
        /** 소형: 카운트, 탭 뱃지 등 */
        sm: 'px-1.5 py-0.5 text-[10px]',
        /** 중형 (기본): 대부분의 뱃지 */
        md: 'px-2 py-0.5 text-xs',
        /** 대형: 초대, 구독 플랜 등 */
        lg: 'px-3 py-1 text-sm',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

/**
 * Badge component
 *
 * @example
 * ```tsx
 * <Badge>라벨</Badge>
 * <Badge variant="success" size="lg">현재 플랜</Badge>
 * <Badge variant="solid-primary">NEW</Badge>
 * <Badge variant="outline">초안</Badge>
 * ```
 */
const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(badgeVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);

Badge.displayName = 'Badge';

export { Badge, badgeVariants };
export default Badge;
