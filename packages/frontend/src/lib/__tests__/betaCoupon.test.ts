import { afterEach, describe, expect, it } from 'vitest';
import { captureBetaCouponFromLocation, clearPendingBetaCoupon, getPendingBetaCoupon, normalizeBetaCoupon } from '../betaCoupon';

afterEach(() => {
  clearPendingBetaCoupon();
  window.history.replaceState(null, '', '/');
});

describe('public beta coupon links', () => {
  it('stores a canonical coupon and removes it from the URL while preserving other navigation state', () => {
    window.history.replaceState({ origin: 'landing' }, '', '/?utm_source=beta&coupon=ab-12#start');

    captureBetaCouponFromLocation();

    expect(getPendingBetaCoupon()).toBe('AB-12');
    expect(window.location.search).toBe('?utm_source=beta');
    expect(window.location.hash).toBe('#start');
    expect(window.history.state).toEqual({ origin: 'landing' });
  });

  it.each(['/?coupon=bad&coupon=VALID', '/invite/example?coupon=VALID', '/?coupon=%C3%9Feta'])(
    'removes coupon values without retaining ambiguous or invalid claims (%s)',
    (path) => {
      window.history.replaceState(null, '', path);

      captureBetaCouponFromLocation();

      expect(window.location.search).toBe('');
      expect(getPendingBetaCoupon()).toBeUndefined();
    },
  );

  it('validates coupon length, prefix, and source characters before case normalization', () => {
    expect(normalizeBetaCoupon(' test_coupon-9 ')).toBe('TEST_COUPON-9');
    expect(normalizeBetaCoupon('ABC')).toBeUndefined();
    expect(normalizeBetaCoupon('_VALID')).toBeUndefined();
    expect(normalizeBetaCoupon('A'.repeat(33))).toBeUndefined();
    expect(normalizeBetaCoupon('ßETA')).toBeUndefined();
  });
});
