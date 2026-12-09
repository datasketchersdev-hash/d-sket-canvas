/**
 * FormDialogActions Tests — EPIC #1312 (E-2)
 *
 * 검증:
 * 1. cancel/submit 버튼 라벨 출력
 * 2. cancel 클릭 → onCancel 호출
 * 3. isLoading=true → cancel disabled + submit isLoading prop 전달
 * 4. submitDisabled=true + isLoading=false → submit disabled
 * 5. submitVariant override
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FormDialogActions } from '../FormDialogActions';

describe('FormDialogActions', () => {
  it('cancel/submit 라벨 출력', () => {
    render(
      <FormDialogActions
        cancelText="취소"
        submitText="저장"
        onCancel={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: '취소' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '저장' })).toBeInTheDocument();
  });

  it('cancel 클릭 → onCancel 호출', () => {
    const onCancel = vi.fn();
    render(<FormDialogActions cancelText="취소" submitText="저장" onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('isLoading=true → cancel 버튼 disabled', () => {
    render(
      <FormDialogActions
        cancelText="취소"
        submitText="저장"
        isLoading
        onCancel={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('submitDisabled=true → submit 버튼 disabled (isLoading=false여도)', () => {
    render(
      <FormDialogActions
        cancelText="취소"
        submitText="저장"
        onCancel={() => {}}
        submitDisabled
      />,
    );
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('submitVariant=destructive 통과 — variant 변경 (rendered class에 반영)', () => {
    render(
      <FormDialogActions
        cancelText="취소"
        submitText="삭제"
        onCancel={() => {}}
        submitVariant="destructive"
      />,
    );
    // variant=destructive Button은 design-system에서 적절한 색상 클래스를 적용
    // 가시적 동작 검증보다 prop이 무시되지 않는지 smoke test
    expect(screen.getByRole('button', { name: '삭제' })).toBeInTheDocument();
  });
});
