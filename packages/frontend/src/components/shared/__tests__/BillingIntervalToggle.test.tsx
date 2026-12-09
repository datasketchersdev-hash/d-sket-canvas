/**
 * BillingIntervalToggle tests
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, opts?: Record<string, unknown>) => {
        const map: Record<string, string> = {
          'plans.monthly': 'Monthly',
          'plans.yearly': 'Yearly',
          'plans.yearlyDiscount': `${opts?.percent ?? 17}% off`,
        };
        return map[key] ?? key;
      },
      i18n: { language: 'en' },
    }),
  };
});

vi.mock('@/components/ui', () => ({
  Badge: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <span className={className}>{children}</span>
  ),
}));

import { BillingIntervalToggle } from '../BillingIntervalToggle';

describe('BillingIntervalToggle', () => {
  it('renders Monthly and Yearly buttons', () => {
    render(<BillingIntervalToggle value="monthly" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /monthly/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /yearly/i })).toBeTruthy();
  });

  it('Monthly button is aria-pressed when value=monthly', () => {
    render(<BillingIntervalToggle value="monthly" onChange={vi.fn()} />);
    const monthly = screen.getByRole('button', { name: /monthly/i });
    expect(monthly.getAttribute('aria-pressed')).toBe('true');
  });

  it('Yearly button is aria-pressed when value=yearly', () => {
    render(<BillingIntervalToggle value="yearly" onChange={vi.fn()} />);
    const yearly = screen.getByRole('button', { name: /yearly/i });
    expect(yearly.getAttribute('aria-pressed')).toBe('true');
  });

  it('calls onChange with "yearly" when yearly button clicked', () => {
    const onChange = vi.fn();
    render(<BillingIntervalToggle value="monthly" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /yearly/i }));
    expect(onChange).toHaveBeenCalledWith('yearly');
  });

  it('calls onChange with "monthly" when monthly button clicked', () => {
    const onChange = vi.fn();
    render(<BillingIntervalToggle value="yearly" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /monthly/i }));
    expect(onChange).toHaveBeenCalledWith('monthly');
  });

  it('shows savings badge with default 17%', () => {
    render(<BillingIntervalToggle value="monthly" onChange={vi.fn()} />);
    expect(screen.getByText('17% off')).toBeTruthy();
  });

  it('shows savings badge with custom percent', () => {
    render(
      <BillingIntervalToggle value="monthly" onChange={vi.fn()} savingsPercent={20} />
    );
    expect(screen.getByText('20% off')).toBeTruthy();
  });
});
