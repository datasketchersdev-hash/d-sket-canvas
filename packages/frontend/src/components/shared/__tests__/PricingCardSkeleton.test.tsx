/**
 * PricingCardSkeleton tests
 */

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { PricingCardSkeleton, PricingSkeletonGrid } from '../PricingCardSkeleton';

describe('PricingCardSkeleton', () => {
  it('renders as aria-hidden', () => {
    const { container } = render(<PricingCardSkeleton />);
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
  });

  it('contains animate-pulse bones', () => {
    const { container } = render(<PricingCardSkeleton />);
    const bones = container.querySelectorAll('.animate-pulse');
    expect(bones.length).toBeGreaterThan(3);
  });
});

describe('PricingSkeletonGrid', () => {
  it('renders 3 skeletons by default', () => {
    const { container } = render(<PricingSkeletonGrid />);
    const cards = container.querySelectorAll('[aria-hidden="true"]');
    expect(cards.length).toBe(3);
  });

  it('renders custom count', () => {
    const { container } = render(<PricingSkeletonGrid count={2} />);
    const cards = container.querySelectorAll('[aria-hidden="true"]');
    expect(cards.length).toBe(2);
  });
});
