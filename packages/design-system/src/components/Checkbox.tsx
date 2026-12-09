/**
 * Checkbox — 커스텀 체크박스 컴포넌트 (#522)
 * MeetingStartDialog 등 인라인 div 기반 체크박스를 대체하는 재사용 컴포넌트
 */

import { cn } from '../utils/cn';

export interface CheckboxProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  /** aria-label (접근성) */
  label?: string;
}

/**
 * 시각적 체크박스 (sr-only input + 커스텀 div)
 * label 래퍼 내부에서 사용하는 경우 onChange 대신 부모 label onClick으로 제어 가능
 */
export function Checkbox({ checked, onChange, disabled, className, label }: CheckboxProps) {
  return (
    <div className={cn('relative flex-shrink-0', className)}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange?.(e.target.checked)}
        disabled={disabled}
        aria-label={label}
        className="sr-only"
      />
      <div
        className={cn(
          'h-4 w-4 rounded border-2 transition-colors',
          checked
            ? 'border-primary-500 bg-primary-500'
            : 'border-[var(--color-border)] bg-transparent',
          disabled && 'opacity-50 cursor-not-allowed',
        )}
        aria-hidden="true"
      >
        {checked && (
          <svg className="h-3 w-3 text-white" viewBox="0 0 12 12" fill="none">
            <path
              d="M2 6l3 3 5-5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
