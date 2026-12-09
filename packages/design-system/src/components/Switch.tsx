/**
 * Switch — Radix UI Switch 래퍼 (#523)
 * Switch.Root + Switch.Thumb를 하나의 컴포넌트로 캡슐화
 */

import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '../utils/cn';

export interface SwitchProps extends SwitchPrimitive.SwitchProps {
  className?: string;
  /** 'sm': h-5 w-9 / 'md'(default): h-6 w-11 */
  size?: 'sm' | 'md';
}

export function Switch({ className, size = 'md', ...props }: SwitchProps) {
  const isSm = size === 'sm';
  return (
    <SwitchPrimitive.Root
      className={cn(
        'rounded-full relative transition-colors',
        isSm ? 'h-5 w-9' : 'h-6 w-11',
        'data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-[var(--color-border)]',
        'focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'block rounded-full bg-white dark:bg-gray-200 shadow-md transition-transform',
          isSm
            ? 'h-4 w-4 data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5'
            : 'h-5 w-5 data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5',
        )}
      />
    </SwitchPrimitive.Root>
  );
}
