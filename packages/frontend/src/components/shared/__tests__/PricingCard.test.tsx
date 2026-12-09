/**
 * PricingCard shared component tests
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SubscriptionPlan } from '@/lib/api';

// ── Mocks ───────────────────────────────────────────────────────────────────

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
          'plans.popular': 'Popular',
          'plans.currentPlan': 'Current Plan',
          'plans.perMonth': 'mo',
          'plans.perYear': 'yr',
          'plans.freeForever': 'Free forever',
          'plans.startFree': 'Start Free',
          'plans.upgrade': 'Upgrade',
          'plans.contactSales': 'Contact Sales',
          'plans.allPlansInclude': 'All plans include ...',
          'plans.monthlyEquivalent': `${opts?.price}/mo (save ${opts?.percent}% annually)`,
          'plans.features.monthlyCredits': 'Monthly Credits',
          'plans.features.maxTeamMembers': 'Team Members',
          'plans.features.realtimeCollaboration': 'Real-time Collaboration',
          'plans.featureValues.unlimited': 'Unlimited',
          'plans.featureValues.included': 'Included',
          'plans.featureValues.notIncluded': 'Not included',
        };
        return map[key] ?? key;
      },
      i18n: { language: 'en' },
    }),
  };
});

vi.mock('@/lib/api', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    subscriptionApi: {
      ...actual.subscriptionApi,
      formatPriceKrw: (price: number) => `₩${price.toLocaleString()}`,
      calculateYearlySavingsPercent: () => 17,
    },
  };
});

vi.mock('@/components/ui', () => ({
  Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    disabled,
    onClick,
    asChild,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; children: React.ReactNode }) => {
    if (asChild) return <>{children}</>;
    return (
      <button onClick={onClick} disabled={disabled} {...props}>
        {children}
      </button>
    );
  },
}));

// ── Import component after mocks ─────────────────────────────────────────────

import { PricingCard } from '../PricingCard';

// ── Fixtures ─────────────────────────────────────────────────────────────────

const freePlan: SubscriptionPlan = {
  id: 'plan-free',
  type: 'free',
  name: 'Free',
  description: 'For personal projects',
  monthlyPriceKrw: 0,
  yearlyPriceKrw: 0,
  monthlyCredits: 50,
  isActive: true,
  features: {
    monthlyCredits: 50,
    maxTeamMembers: 1,
    maxWorkspaces: 1,
    maxCanvasesPerWorkspace: 3,
    maxStorageMb: 100,
    aiPriority: 1,
    realtimeCollaboration: false,
    versionHistory: false,
    historyRetentionDays: 0,
    exportEnabled: true,
    apiAccess: false,
    customBranding: false,
    prioritySupport: false,
    ssoEnabled: false,
  },
};

const proPlan: SubscriptionPlan = {
  id: 'plan-pro',
  type: 'pro',
  name: 'Pro',
  description: 'For teams',
  monthlyPriceKrw: 12000,
  yearlyPriceKrw: 120000,
  monthlyCredits: 500,
  isActive: true,
  features: {
    monthlyCredits: 500,
    maxTeamMembers: -1,
    maxWorkspaces: -1,
    maxCanvasesPerWorkspace: -1,
    maxStorageMb: 10000,
    aiPriority: 8,
    realtimeCollaboration: true,
    versionHistory: true,
    historyRetentionDays: 365,
    exportEnabled: true,
    apiAccess: true,
    customBranding: true,
    prioritySupport: true,
    ssoEnabled: false,
  },
};

function renderCard(props: Partial<React.ComponentProps<typeof PricingCard>> = {}) {
  return render(
    <MemoryRouter>
      <PricingCard plan={proPlan} billingInterval="monthly" {...props} />
    </MemoryRouter>
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('PricingCard — rendering', () => {
  it('shows plan name', () => {
    renderCard({ plan: proPlan });
    expect(screen.getByText('Pro')).toBeTruthy();
  });

  it('shows plan description', () => {
    renderCard({ plan: proPlan });
    expect(screen.getByText('For teams')).toBeTruthy();
  });

  it('shows monthly price', () => {
    renderCard({ plan: proPlan, billingInterval: 'monthly' });
    expect(screen.getByText(/₩12,000/)).toBeTruthy();
  });

  it('shows yearly price', () => {
    renderCard({ plan: proPlan, billingInterval: 'yearly' });
    expect(screen.getByText(/₩120,000/)).toBeTruthy();
  });

  it('shows yearly monthly-equivalent text', () => {
    renderCard({ plan: proPlan, billingInterval: 'yearly' });
    expect(screen.getByText(/save 17%/)).toBeTruthy();
  });

  it('shows "Free forever" for free plan', () => {
    renderCard({ plan: freePlan });
    expect(screen.getByText('Free forever')).toBeTruthy();
  });
});

describe('PricingCard — badges', () => {
  it('shows Popular badge for pro plan', () => {
    renderCard({ plan: proPlan });
    expect(screen.getByText('Popular')).toBeTruthy();
  });

  it('does NOT show Popular badge for free plan', () => {
    renderCard({ plan: freePlan });
    expect(screen.queryByText('Popular')).toBeNull();
  });

  it('shows Current Plan badge when isCurrentPlan + showCurrentBadge', () => {
    renderCard({ plan: proPlan, isCurrentPlan: true, showCurrentBadge: true });
    // Badge AND button label are both "Current Plan"
    expect(screen.getAllByText('Current Plan').length).toBeGreaterThanOrEqual(1);
  });
});

describe('PricingCard — CTA modes', () => {
  it('renders Link when ctaHref provided (landing mode)', () => {
    const { container } = renderCard({ plan: freePlan, ctaHref: '/auth/register' });
    const link = container.querySelector('a[href="/auth/register"]');
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('Start Free');
  });

  it('calls onSelect when button clicked (billing mode)', () => {
    const onSelect = vi.fn();
    renderCard({ plan: proPlan, onSelect });
    fireEvent.click(screen.getByRole('button', { name: /upgrade/i }));
    expect(onSelect).toHaveBeenCalledWith(proPlan);
  });

  it('CTA is disabled when isCurrentPlan (billing mode)', () => {
    renderCard({ plan: proPlan, isCurrentPlan: true, onSelect: vi.fn() });
    const btn = screen.getByRole('button');
    expect(btn).toBeDisabled();
  });

  it('Contact Sales CTA for enterprise plan', () => {
    const enterprisePlan: SubscriptionPlan = {
      ...proPlan,
      id: 'plan-enterprise',
      type: 'enterprise',
      name: 'Enterprise',
      monthlyPriceKrw: 0,
      yearlyPriceKrw: 0,
    };
    renderCard({ plan: enterprisePlan, ctaHref: '/contact' });
    expect(screen.getByText('Contact Sales')).toBeTruthy();
  });
});

describe('PricingCard — features list', () => {
  it('renders highlight features', () => {
    renderCard({
      plan: proPlan,
      highlightFeatures: ['monthlyCredits', 'realtimeCollaboration'],
    });
    expect(screen.getByText('Monthly Credits')).toBeTruthy();
    expect(screen.getByText('Real-time Collaboration')).toBeTruthy();
  });

  it('formats unlimited value correctly', () => {
    renderCard({
      plan: proPlan,
      highlightFeatures: ['maxTeamMembers'],
    });
    expect(screen.getByText('Unlimited')).toBeTruthy();
  });
});
