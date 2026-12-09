const PENDING_BETA_COUPON = 'canvas:beta-coupon:v1';
const COUPON_CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{3,31}$/;

let pendingCouponInMemory: string | undefined;

export function normalizeBetaCoupon(value: string): string | undefined {
  const code = value.trim();
  return COUPON_CODE.test(code) ? code.toUpperCase() : undefined;
}

export function getPendingBetaCoupon(): string | undefined {
  try {
    const stored = window.sessionStorage.getItem(PENDING_BETA_COUPON);
    return stored ? normalizeBetaCoupon(stored) : pendingCouponInMemory;
  } catch {
    return pendingCouponInMemory;
  }
}

export function clearPendingBetaCoupon(): void {
  pendingCouponInMemory = undefined;
  try {
    window.sessionStorage.removeItem(PENDING_BETA_COUPON);
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

export function captureBetaCouponFromLocation(): void {
  const url = new URL(window.location.href);
  const codes = url.searchParams.getAll('coupon');
  if (codes.length === 0) return;

  url.searchParams.delete('coupon');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);

  // Only the landing entry point starts a coupon claim, and ambiguous links are ignored.
  const [rawCode] = codes;
  const code = url.pathname === '/' && codes.length === 1 && rawCode ? normalizeBetaCoupon(rawCode) : undefined;
  if (!code) return;

  pendingCouponInMemory = code;
  try {
    window.sessionStorage.setItem(PENDING_BETA_COUPON, code);
  } catch {
    // In-memory fallback supports same-page sign-in when storage is unavailable.
  }
}
