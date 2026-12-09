/**
 * Payment Gateway Abstraction (#849)
 *
 * Decouples Billing UI from TossPayments SDK.
 * To swap providers (e.g. Stripe): replace `tossPaymentGateway` with a new
 * implementation without touching Billing.tsx or CreditPurchase.tsx.
 */

export interface RequestPaymentParams {
  amount: number;
  orderId: string;
  orderName: string;
  successUrl: string;
  failUrl: string;
}

export interface PaymentGateway {
  requestPayment(params: RequestPaymentParams): Promise<void>;
}

/**
 * TossPayments implementation.
 * All SDK-specific logic is isolated here — callers depend only on the interface.
 */
const tossPaymentGateway: PaymentGateway = {
  async requestPayment(params: RequestPaymentParams): Promise<void> {
    // Dynamic import keeps TossPayments SDK loading out of the initial bundle
    const { getTossPayments } = await import('@/lib/tosspayments');
    // 'ANONYMOUS' is the TossPayments well-known constant for guest/anonymous checkout
    const ANONYMOUS_KEY = 'ANONYMOUS';
    const tossPayments = await getTossPayments();
    const payment = tossPayments.payment({ customerKey: ANONYMOUS_KEY });
    await payment.requestPayment({
      method: 'CARD',
      amount: { currency: 'KRW', value: params.amount },
      orderId: params.orderId,
      orderName: params.orderName,
      successUrl: params.successUrl,
      failUrl: params.failUrl,
    });
  },
};

/**
 * Singleton gateway — swap this to change the payment provider.
 * e.g. export const paymentGateway: PaymentGateway = stripePaymentGateway;
 */
export const paymentGateway: PaymentGateway = tossPaymentGateway;
