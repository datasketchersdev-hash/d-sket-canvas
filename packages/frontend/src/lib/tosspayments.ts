/**
 * TossPayments JS SDK — singleton loader
 *
 * Usage:
 *   const tossPayments = await getTossPayments();
 *   const payment = tossPayments.payment({ customerKey });
 *   await payment.requestPayment({ method: 'CARD', ... });
 */

import { loadTossPayments } from '@tosspayments/tosspayments-sdk';

const CLIENT_KEY = import.meta.env.VITE_TOSSPAYMENTS_CLIENT_KEY as string | undefined;

let tossPaymentsPromise: ReturnType<typeof loadTossPayments> | null = null;

export function getTossPayments() {
  if (!CLIENT_KEY) {
    throw new Error('TossPayments client key not configured (VITE_TOSSPAYMENTS_CLIENT_KEY)');
  }
  if (!tossPaymentsPromise) {
    tossPaymentsPromise = loadTossPayments(CLIENT_KEY);
  }
  return tossPaymentsPromise;
}
