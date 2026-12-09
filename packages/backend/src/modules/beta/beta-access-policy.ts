import type { ConfigService } from '@nestjs/config';

const MILLISECONDS_PER_MINUTE = 60_000;

export const BETA_AUDIO_LIMIT_MS = {
  standard: 60 * MILLISECONDS_PER_MINUTE,
  coupon: 600 * MILLISECONDS_PER_MINUTE,
} as const;
export const BETA_PASS_VALIDITY_DAYS = 30;

export interface PublicBetaAccess {
  standardMinutes: number;
  couponMinutes: number;
  validityDays: number;
}

export function isBetaAccessEnabled(config: ConfigService): boolean {
  return config.get('BETA_ACCESS_ENABLED') === 'true';
}

export function getPublicBetaAccess(config: ConfigService): PublicBetaAccess | null {
  if (!isBetaAccessEnabled(config)) return null;

  return {
    standardMinutes: BETA_AUDIO_LIMIT_MS.standard / MILLISECONDS_PER_MINUTE,
    couponMinutes: BETA_AUDIO_LIMIT_MS.coupon / MILLISECONDS_PER_MINUTE,
    validityDays: BETA_PASS_VALIDITY_DAYS,
  };
}
