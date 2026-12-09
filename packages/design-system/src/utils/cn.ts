import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Tailwind 클래스 조합 + 충돌 해결 헬퍼.
 *
 *   <div className={cn('p-2', isActive && 'bg-blue-500', props.className)} />
 *
 * twMerge가 마지막 클래스를 우선 적용하므로 props.className이 컴포넌트 기본값을
 * 안전하게 오버라이드한다. 디자인 시스템 컴포넌트의 표준 사용 패턴.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
