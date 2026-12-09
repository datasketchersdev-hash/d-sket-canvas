import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../utils/cn';

const filledButton =
  'border border-[var(--color-button-primary-border)] bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)] hover:bg-[var(--color-button-primary-hover)] active:bg-[var(--color-button-primary-active)]';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--color-button-focus)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: filledButton,
        secondary: filledButton,
        accent: filledButton,
        outline:
          'border border-[var(--color-border-strong)] bg-transparent hover:bg-surface-hover focus-visible:border-[var(--color-border-strong)]',
        ghost:
          'bg-transparent hover:bg-surface/80 hover:backdrop-blur-sm',
        destructive:
          'bg-error-500 text-white hover:bg-error-600 active:bg-error-700',
        /** error — destructive alias (DS 정합성: Badge/Input의 error 시맨틱과 통일) */
        error:
          'bg-error-500 text-white hover:bg-error-600 active:bg-error-700',
        link: 'text-[color:var(--color-text-primary)] underline-offset-4 hover:underline',
        ai: filledButton,
      },
      size: {
        xs: 'h-7 px-2.5 text-xs',
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-6 text-base',
        xl: 'h-14 px-8 text-lg',
        icon: 'h-10 w-10',
        'icon-sm': 'h-8 w-8',
        'icon-lg': 'h-12 w-12',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /**
   * If true, the button will render as a child component (Slot)
   */
  asChild?: boolean;
  /**
   * If true, the button will show a loading spinner
   */
  isLoading?: boolean;
}

/**
 * Button component with multiple variants and sizes
 *
 * @example
 * ```tsx
 * <Button variant="primary" size="md">Click me</Button>
 * <Button variant="ai" isLoading>Generate with AI</Button>
 * ```
 */
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, isLoading = false, children, disabled, ...props }, ref) => {
    // asChild → Slot requires exactly one child element; skip spinner wrapper
    if (asChild) {
      // Slot doesn't type-check ButtonHTMLAttributes — cast via data attr
      const slotProps = {
        className: cn(buttonVariants({ variant, size, className }), 'relative'),
        ref: ref as React.Ref<HTMLElement>,
        'aria-disabled': disabled || isLoading || undefined,
        ...props,
      };
      return <Slot {...slotProps}>{children}</Slot>;
    }

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }), 'relative')}
        ref={ref}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <svg
              className="animate-spin h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </div>
        )}
        <span className={cn('inline-flex items-center gap-2', isLoading && 'invisible')}>
          {children}
        </span>
      </button>
    );
  }
);

Button.displayName = 'Button';

export { Button, buttonVariants };
