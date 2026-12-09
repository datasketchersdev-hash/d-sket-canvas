import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { arePaymentsEnabled } from './payment-availability';

/**
 * TossPayments API response types
 */
export interface TossPaymentResponse {
  paymentKey: string;
  orderId: string;
  orderName: string;
  status: string;
  requestedAt: string;
  approvedAt?: string;
  card?: {
    company: string;
    number: string;
    installmentPlanMonths: number;
    isInterestFree: boolean;
    approveNo: string;
    useCardPoint: boolean;
    cardType: string;
    ownerType: string;
    acquireStatus: string;
  };
  transfer?: {
    bank: string;
    settlementStatus: string;
  };
  virtualAccount?: {
    accountNumber: string;
    accountType: string;
    bank: string;
    customerName: string;
    dueDate: string;
    expired: boolean;
    settlementStatus: string;
  };
  easyPay?: {
    provider: string;
    amount: number;
    discountAmount: number;
  };
  receipt?: {
    url: string;
  };
  totalAmount: number;
  balanceAmount: number;
  suppliedAmount: number;
  vat: number;
  method: string;
  version: string;
}

export interface TossPaymentError {
  code: string;
  message: string;
}

export interface TossRefundResponse {
  paymentKey: string;
  orderId: string;
  status: string;
  cancels: Array<{
    cancelAmount: number;
    cancelReason: string;
    taxFreeAmount: number;
    taxExemptionAmount: number;
    refundableAmount: number;
    easyPayDiscountAmount: number;
    canceledAt: string;
    transactionKey: string;
  }>;
}

/**
 * TossPayments Gateway Service
 *
 * Handles all communication with TossPayments API including:
 * - Payment confirmation
 * - Refunds
 * - Billing key management for subscriptions
 */
@Injectable()
export class TossPaymentsService {
  private readonly logger = new Logger(TossPaymentsService.name);
  private readonly apiUrl: string;
  private readonly secretKey: string;
  private readonly clientKey: string;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.apiUrl = this.configService.get<string>(
      'TOSSPAYMENTS_API_URL',
      'https://api.tosspayments.com/v1',
    );
    this.secretKey = this.configService.get<string>('TOSSPAYMENTS_SECRET_KEY', '');
    this.clientKey = this.configService.get<string>('TOSSPAYMENTS_CLIENT_KEY', '');

    this.enabled = arePaymentsEnabled(this.configService);
    if (!this.enabled) {
      this.logger.warn('Payments explicitly disabled for this instance.');
      return;
    }
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');

    // Fail-fast in production if payment keys are not configured
    if (nodeEnv === 'production') {
      if (!this.secretKey) {
        throw new InternalServerErrorException(
          'TOSSPAYMENTS_SECRET_KEY is required in production. ' +
            'Payment processing will not work without this configuration.',
        );
      }
      if (!this.clientKey) {
        throw new InternalServerErrorException(
          'TOSSPAYMENTS_CLIENT_KEY is required in production. ' +
            'Frontend payment widget will not work without this configuration.',
        );
      }
    } else if (!this.secretKey) {
      this.logger.warn(
        'TossPayments secret key not configured. Payment features will be disabled.',
      );
    }
  }

  /**
   * Get TossPayments client key for frontend
   */
  getClientKey(): string {
    this.assertPaymentsEnabled();
    return this.clientKey;
  }

  /**
   * Confirm a payment after user completes checkout
   */
  async confirmPayment(
    paymentKey: string,
    orderId: string,
    amount: number,
  ): Promise<TossPaymentResponse> {
    const url = `${this.apiUrl}/payments/confirm`;

    const response = await this.makeRequest<TossPaymentResponse>(url, 'POST', {
      paymentKey,
      orderId,
      amount,
    });

    this.logger.log(
      `[tosspayments] payment confirmed: paymentKey=${paymentKey} orderId=${orderId} amount=${amount}`,
    );
    return response;
  }

  /**
   * Get payment details by payment key
   */
  async getPayment(paymentKey: string): Promise<TossPaymentResponse> {
    const url = `${this.apiUrl}/payments/${paymentKey}`;
    return this.makeRequest<TossPaymentResponse>(url, 'GET');
  }

  /**
   * Cancel/refund a payment
   */
  async cancelPayment(
    paymentKey: string,
    cancelReason: string,
    cancelAmount?: number,
  ): Promise<TossRefundResponse> {
    const url = `${this.apiUrl}/payments/${paymentKey}/cancel`;

    const body: Record<string, unknown> = { cancelReason };
    if (cancelAmount) {
      body.cancelAmount = cancelAmount;
    }

    const response = await this.makeRequest<TossRefundResponse>(url, 'POST', body);
    this.logger.log(
      `[tosspayments] payment cancelled: paymentKey=${paymentKey} amount=${cancelAmount ?? 'full'} reason="${cancelReason}"`,
    );
    return response;
  }

  /**
   * Issue a billing key for subscription payments
   */
  async issueBillingKey(
    authKey: string,
    customerKey: string,
  ): Promise<{ billingKey: string; customerKey: string; cardInfo: Record<string, unknown> }> {
    const url = `${this.apiUrl}/billing/authorizations/issue`;

    const response = await this.makeRequest<{
      billingKey: string;
      customerKey: string;
      card: Record<string, unknown>;
    }>(url, 'POST', {
      authKey,
      customerKey,
    });

    this.logger.log(
      `[tosspayments] billing key issued: customerKey=${customerKey} billingKey=${response.billingKey.slice(0, 8)}...`,
    );
    return {
      billingKey: response.billingKey,
      customerKey: response.customerKey,
      cardInfo: response.card,
    };
  }

  /**
   * Charge a subscription using billing key
   */
  async chargeBillingKey(
    billingKey: string,
    customerKey: string,
    amount: number,
    orderId: string,
    orderName: string,
  ): Promise<TossPaymentResponse> {
    const url = `${this.apiUrl}/billing/${billingKey}`;

    const response = await this.makeRequest<TossPaymentResponse>(url, 'POST', {
      customerKey,
      amount,
      orderId,
      orderName,
    });

    this.logger.log(
      `[tosspayments] billing charged: billingKey=${billingKey.slice(0, 8)}... customerKey=${customerKey} amount=${amount} orderId=${orderId}`,
    );
    return response;
  }

  /**
   * Create a TossPayments Payment Link (결제 링크) and return the hosted checkout URL.
   *
   * Uses POST /v1/payment-links — returns a unique, time-limited URL that TossPayments hosts.
   * The FE can redirect users directly to this URL without needing the JavaScript widget SDK.
   *
   * @see https://docs.tosspayments.com/reference/payment-link
   */
  async createPaymentLink(
    orderId: string,
    orderName: string,
    amount: number,
    successUrl: string,
    failUrl: string,
  ): Promise<string> {
    const url = `${this.apiUrl}/payment-links`;

    const response = await this.makeRequest<{ link: string }>(url, 'POST', {
      orderId,
      orderName,
      amount,
      successUrl,
      failUrl,
      flowMode: 'DEFAULT',
    });

    if (!response || !response.link) {
      this.logger.error(`[tosspayments] createPaymentLink null/empty response: orderId=${orderId}`);
      throw new InternalServerErrorException(
        'Payment link creation failed: empty response from payment gateway',
      );
    }

    this.logger.log(`[tosspayments] payment link created: orderId=${orderId} amount=${amount}`);
    return response.link;
  }

  /**
   * Validate signed webhook events that include TossPayments signature headers.
   * General payment events are verified by re-querying the Payment API instead.
   */
  validateWebhookSignature(body: string, transmissionTime: string, signature: string): boolean {
    if (!this.enabled) return false;

    const webhookSecret = this.configService.get<string>('TOSSPAYMENTS_WEBHOOK_SECRET');

    if (!webhookSecret) {
      this.logger.error(
        '[tosspayments] webhook rejected: TOSSPAYMENTS_WEBHOOK_SECRET not configured',
      );
      return false;
    }

    if (!transmissionTime) {
      this.logger.warn(
        `[tosspayments] webhook transmission time missing: payloadLen=${body.length}`,
      );
      return false;
    }

    if (!signature) {
      this.logger.warn(`[tosspayments] webhook signature missing: payloadLen=${body.length}`);
      return false;
    }

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(`${body}:${transmissionTime}`)
      .digest('base64');

    try {
      const isValid = crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
      if (!isValid) {
        // ERROR — signature mismatch is a security event
        this.logger.error(
          `[tosspayments] webhook signature INVALID: ` +
            `expected=${expected.substring(0, 8)}... received=${signature.substring(0, 8)}... payloadLen=${body.length}`,
        );
      }
      return isValid;
    } catch {
      this.logger.warn(`Webhook signature length mismatch — payloadLength=${body.length}`);
      return false;
    }
  }

  private assertPaymentsEnabled(): void {
    if (!this.enabled) {
      throw new ServiceUnavailableException('Payments are disabled for this instance.');
    }
  }

  /** Request timeout in ms */
  private readonly REQUEST_TIMEOUT_MS = 10_000;
  /** Max retry attempts for transient network errors */
  private readonly MAX_RETRIES = 2;

  /**
   * Make authenticated request to TossPayments API
   * Includes timeout and exponential-backoff retry for transient errors.
   */
  private async makeRequest<T>(
    url: string,
    method: 'GET' | 'POST',
    body?: Record<string, unknown>,
  ): Promise<T> {
    this.assertPaymentsEnabled();
    if (!this.secretKey) {
      throw new BadRequestException('TossPayments is not configured');
    }

    const auth = Buffer.from(`${this.secretKey}:`).toString('base64');

    const options: RequestInit = {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(this.REQUEST_TIMEOUT_MS),
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    let _lastError: unknown;

    for (let attempt = 0; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        const response = await fetch(url, options);
        const data = await response.json();

        if (!response.ok) {
          // Type guard for TossPaymentError
          const errorMessage =
            typeof data === 'object' &&
            data !== null &&
            'message' in data &&
            typeof data.message === 'string'
              ? data.message
              : 'Payment failed';
          const errorCode =
            typeof data === 'object' &&
            data !== null &&
            'code' in data &&
            typeof data.code === 'string'
              ? data.code
              : 'UNKNOWN';

          this.logger.error(`TossPayments API error: ${errorCode} - ${errorMessage}`);
          // API-level errors are not transient — do not retry
          throw new BadRequestException(`Payment error: ${errorMessage}`);
        }

        return data as T;
      } catch (error) {
        if (error instanceof BadRequestException) {
          throw error;
        }

        _lastError = error;
        const isTimeout = error instanceof Error && error.name === 'TimeoutError';
        const isNetworkError = error instanceof TypeError;

        if ((isTimeout || isNetworkError) && attempt < this.MAX_RETRIES) {
          const backoffMs = 200 * Math.pow(2, attempt); // 200ms, 400ms
          this.logger.warn(
            `TossPayments request failed (attempt ${attempt + 1}/${this.MAX_RETRIES + 1}), retrying in ${backoffMs}ms: ${error instanceof Error ? error.message : error}`,
          );
          await new Promise(resolve => setTimeout(resolve, backoffMs));
          continue;
        }

        this.logger.error(
          `TossPayments request failed after ${attempt + 1} attempt(s): ${error instanceof Error ? error.message : error}`,
        );
        break;
      }
    }

    throw new BadRequestException('Payment service unavailable');
  }
}
