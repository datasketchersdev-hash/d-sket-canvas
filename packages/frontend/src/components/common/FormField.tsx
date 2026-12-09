/**
 * FormField — Label + 입력 element 스캐폴드
 *
 * 폼의 필드 한 줄에서 반복되는 구조:
 *   <div className="space-y-2">
 *     <Label htmlFor={id} required={required}>{label}</Label>
 *     {description && <p ...>{description}</p>}
 *     <Input id={id} {...} />       ← children으로 주입
 *   </div>
 *
 * 에러 메시지 표시는 design-system Input의 `error` prop이 담당하므로
 * 이 컴포넌트는 별도 error UI를 제공하지 않는다.
 *
 * 라벨 옆에 사이드 액션(예: "forgot password" 링크)이 필요한 케이스는
 * 이 컴포넌트보다 직접 Label/Input을 조립하는 게 더 유연하다 — 그런 케이스에는
 * 강제로 적용하지 말 것.
 */

import { memo, type ReactNode } from 'react';
import { Label } from '@d-sket/design-system';
import { cn } from '@/lib/utils';

export interface FormFieldProps {
  /** input/textarea의 `id`, Label의 `htmlFor`와 일치해야 함 */
  id: string;
  /** Label 표시 텍스트/노드 */
  label: ReactNode;
  /** 필수 마커 표시 */
  required?: boolean;
  /** 보조 설명. Label 바로 아래, input 위에 렌더 */
  description?: ReactNode;
  /** 래퍼 div 추가 클래스 (default: `space-y-2`) */
  className?: string;
  /** 실제 input/textarea/select 등 입력 element */
  children: ReactNode;
}

export const FormField = memo(function FormField({
  id,
  label,
  required = false,
  description,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      {description && (
        <p className="text-sm text-[var(--color-text-secondary)]">{description}</p>
      )}
      {children}
    </div>
  );
});
