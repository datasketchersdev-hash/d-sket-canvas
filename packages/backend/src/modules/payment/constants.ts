import { CreditPackageDto } from './dto';

/**
 * Available credit packages for purchase.
 * Separated from DTO file to keep DTOs focused on data shapes (#742).
 */
export const CREDIT_PACKAGES: CreditPackageDto[] = [
  {
    id: 'credits-100',
    credits: 100,
    priceKrw: 9900,
    bonusCredits: 0,
    description: 'Basic',
    isPopular: false,
  },
  {
    id: 'credits-500',
    credits: 500,
    priceKrw: 39900,
    bonusCredits: 50,
    description: 'Popular',
    isPopular: true,
  },
  {
    id: 'credits-1000',
    credits: 1000,
    priceKrw: 69900,
    bonusCredits: 150,
    description: 'Best Value',
    isPopular: false,
  },
  {
    id: 'credits-5000',
    credits: 5000,
    priceKrw: 299000,
    bonusCredits: 1000,
    description: 'Enterprise',
    isPopular: false,
  },
];
