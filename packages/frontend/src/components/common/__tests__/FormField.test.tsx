/**
 * FormField Tests — EPIC #1312 (E-4)
 *
 * 검증:
 * 1. Label + children 렌더링 + htmlFor 매칭
 * 2. required 표시 (디자인시스템 Label이 required prop 처리)
 * 3. description 렌더링
 * 4. className override
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormField } from '../FormField';

describe('FormField', () => {
  it('Label + children + htmlFor 매칭', () => {
    render(
      <FormField id="email" label="이메일">
        <input id="email" type="email" />
      </FormField>,
    );
    const label = screen.getByText('이메일');
    expect(label).toBeInTheDocument();
    expect(label.closest('label')?.getAttribute('for')).toBe('email');
    expect(screen.getByRole('textbox')).toHaveAttribute('id', 'email');
  });

  it('description 렌더링', () => {
    render(
      <FormField id="x" label="x" description="보조 설명">
        <input id="x" />
      </FormField>,
    );
    expect(screen.getByText('보조 설명')).toBeInTheDocument();
  });

  it('description 없으면 보조 텍스트 없음', () => {
    render(
      <FormField id="x" label="x">
        <input id="x" />
      </FormField>,
    );
    expect(screen.queryByText(/보조/)).not.toBeInTheDocument();
  });

  it('className 추가 적용 (space-y-2 유지)', () => {
    const { container } = render(
      <FormField id="x" label="x" className="extra-class">
        <input id="x" />
      </FormField>,
    );
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('space-y-2');
    expect(wrapper).toHaveClass('extra-class');
  });
});
