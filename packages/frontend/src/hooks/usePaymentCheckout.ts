import {
  ApiError,
  paymentApi,
  type InitiatePaymentDto,
  type PaymentInitiationResponse,
} from '@/lib/api';
import { paymentGateway } from '@/lib/payment';

export type PaymentCheckoutResult =
  | {
      ok: true;
      response: PaymentInitiationResponse;
    }
  | {
      ok: false;
      reason: 'pending-conflict';
    }
  | {
      ok: false;
      reason: 'error';
      error: unknown;
    };

interface StartPaymentCheckoutParams {
  dto: InitiatePaymentDto;
  successUrl: string;
  failUrl: string;
}

export async function startPaymentCheckout({
  dto,
  successUrl,
  failUrl,
}: StartPaymentCheckoutParams): Promise<PaymentCheckoutResult> {
  try {
    const response = await paymentApi.initiate(dto);
    await paymentGateway.requestPayment({
      amount: response.amount,
      orderId: response.orderId,
      orderName: response.orderName,
      successUrl,
      failUrl,
    });
    return { ok: true, response };
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      return { ok: false, reason: 'pending-conflict' };
    }

    return { ok: false, reason: 'error', error };
  }
}
