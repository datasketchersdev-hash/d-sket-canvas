/**
 * FormDialogActions — Dialog 폼 푸터의 Cancel/Submit 버튼 쌍
 *
 * 대부분의 폼 dialog가 동일한 구조를 가진다:
 *  - 좌측: type="button" variant="ghost" (취소, disabled while loading)
 *  - 우측: type="submit" variant="primary" (저장, isLoading 표시 + 조건부 disabled)
 *
 * 디자인 시스템의 DialogFooter 안에 넣어 사용:
 *
 *   <DialogFooter>
 *     <FormDialogActions
 *       cancelText={t('common:cancel')}
 *       submitText={t('rename.submit')}
 *       isLoading={isLoading}
 *       onCancel={onClose}
 *     />
 *   </DialogFooter>
 *
 * 단순 Cancel/Submit이 아닌 추가 액션(예: secondary action, danger 등)이 필요하면
 * 이 컴포넌트 대신 직접 Button을 배치한다.
 */

import { memo } from 'react';
import { Button } from '@d-sket/design-system';

export interface FormDialogActionsProps {
  /** 취소 버튼 라벨 */
  cancelText: string;
  /** 제출 버튼 라벨 */
  submitText: string;
  /** 진행 중이면 제출 버튼에 spinner 표시 + 취소 버튼 disabled */
  isLoading?: boolean;
  /** 취소 클릭 핸들러 */
  onCancel: () => void;
  /** 제출 버튼 추가 disabled 조건 (예: 폼 invalid). isLoading은 이미 처리됨 */
  submitDisabled?: boolean;
  /** 제출 버튼 variant override (기본 'primary'). design-system Button과 정렬. */
  submitVariant?: 'primary' | 'destructive' | 'ai';
}

export const FormDialogActions = memo(function FormDialogActions({
  cancelText,
  submitText,
  isLoading = false,
  onCancel,
  submitDisabled = false,
  submitVariant = 'primary',
}: FormDialogActionsProps) {
  return (
    <>
      <Button type="button" variant="ghost" onClick={onCancel} disabled={isLoading}>
        {cancelText}
      </Button>
      <Button
        type="submit"
        variant={submitVariant}
        disabled={submitDisabled || isLoading}
        isLoading={isLoading}
      >
        {submitText}
      </Button>
    </>
  );
});
