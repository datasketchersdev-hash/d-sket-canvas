/**
 * Payment API Client
 * API client for payment management
 */

import i18next from 'i18next';
import { api } from './client';
// getI18nLocale moved to formatPriceKrw in utils.ts
import { trackPurchase } from '@/lib/analytics';

// Types
export type PaymentStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'canceled' | 'refunded' | 'disputed';
export type PaymentType = 'subscription' | 'credit_purchase' | 'addon' | 'refund';
export type PaymentMethod = 'card' | 'bank_transfer' | 'virtual_account' | 'mobile' | 'easy_pay';

export interface CreditPackage {
  id: string;
  credits: number;
  priceKrw: number;
  bonusCredits: number;
  description?: string;
  isPopular: boolean;
}

export interface Payment {
  id: string;
  userId: string;
  subscriptionId?: string;
  type: PaymentType;
  status: PaymentStatus;
  method?: PaymentMethod;
  amount: number;
  currency: string;
  refundedAmount: number;
  description: string;
  externalPaymentId?: string;
  receiptUrl?: string;
  gateway: string;
  completedAt?: string;
  failedAt?: string;
  refundedAt?: string;
  createdAt: string;
}

export interface PaymentInitiationResponse {
  paymentId: string;
  orderId: string;
  checkoutUrl: string | null;
  amount: number;
  orderName: string;
}

export interface PaymentVerificationResponse {
  payment: Payment;
  success: boolean;
  creditsAdded?: number;
}

export interface PaymentListResponse {
  items: Payment[];
  total: number;
  totalAmount: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface BillingSummary {
  totalSpent: number;
  thisMonthSpent: number;
  paymentCount: number;
  nextBillingDate?: string;
  nextBillingAmount?: number;
  recentPayments: Payment[];
}

export interface InitiatePaymentDto {
  type: PaymentType;
  amount: number;
  subscriptionId?: string;
  credits?: number;
  successUrl?: string;
  failUrl?: string;
}

export interface VerifyPaymentDto {
  paymentKey: string;
  orderId: string;
  amount: number;
}

export interface RefundRequestDto {
  paymentId: string;
  amount?: number;
  reason: string;
}

export interface QueryPaymentsDto {
  status?: PaymentStatus;
  type?: PaymentType;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

/**
 * Get available credit packages
 */
export async function getCreditPackages(): Promise<CreditPackage[]> {
  return api.get<CreditPackage[]>('/payments/credit-packages');
}

/**
 * Get TossPayments client key
 */
export async function getClientKey(): Promise<{ clientKey: string }> {
  return api.get<{ clientKey: string }>('/payments/client-key');
}

/**
 * Initiate a payment
 */
export async function initiatePayment(dto: InitiatePaymentDto): Promise<PaymentInitiationResponse> {
  return api.post<PaymentInitiationResponse>('/payments/initiate', dto);
}

/**
 * Verify payment after TossPayments redirect
 */
export async function verifyPayment(dto: VerifyPaymentDto): Promise<PaymentVerificationResponse> {
  const result = await api.post<PaymentVerificationResponse>('/payments/verify', dto);
  if (result.success) {
    trackPurchase({
      type: result.creditsAdded ? 'credits' : 'subscription',
      amount: dto.amount,
    });
  }
  return result;
}

/**
 * Request a refund
 */
export async function refundPayment(dto: RefundRequestDto): Promise<Payment> {
  return api.post<Payment>('/payments/refund', dto);
}

/**
 * Get payment details
 */
export async function getPayment(id: string): Promise<Payment> {
  return api.get<Payment>(`/payments/${id}`);
}

/**
 * List user's payments
 */
export async function listPayments(query?: QueryPaymentsDto): Promise<PaymentListResponse> {
  const params = new URLSearchParams();

  if (query?.status) params.set('status', query.status);
  if (query?.type) params.set('type', query.type);
  if (query?.startDate) params.set('startDate', query.startDate);
  if (query?.endDate) params.set('endDate', query.endDate);
  if (query?.page) params.set('page', query.page.toString());
  if (query?.limit) params.set('limit', query.limit.toString());

  const queryString = params.toString();
  return api.get<PaymentListResponse>(`/payments${queryString ? `?${queryString}` : ''}`);
}

/**
 * Cancel the current user's active pending payment
 */
export async function cancelPendingPayment(): Promise<{ canceled: boolean; paymentId: string }> {
  return api.post<{ canceled: boolean; paymentId: string }>('/payments/cancel-pending', {});
}

/**
 * Get billing summary
 */
export async function getBillingSummary(): Promise<BillingSummary> {
  return api.get<BillingSummary>('/payments/billing-summary');
}

// #561: Import from utils — single source of truth
import { formatPriceKrw } from '@/lib/utils';
export { formatPriceKrw };

/**
 * Get payment status display text
 */
export function getPaymentStatusText(status: PaymentStatus): string {
  return i18next.t(`billing:history.statusLabels.${status}`, { defaultValue: status }) as string;
}

const PAYMENT_TYPE_KEY: Record<PaymentType, string> = {
  subscription: 'subscription',
  credit_purchase: 'creditPurchase',
  addon: 'addon',
  refund: 'refund',
};

/**
 * Get payment type display text
 */
export function getPaymentTypeText(type: PaymentType): string {
  return i18next.t(`billing:history.typeLabels.${PAYMENT_TYPE_KEY[type]}`, { defaultValue: type }) as string;
}

const PAYMENT_METHOD_KEY: Record<PaymentMethod, string> = {
  card: 'card',
  bank_transfer: 'bankTransfer',
  virtual_account: 'virtualAccount',
  mobile: 'mobile',
  easy_pay: 'easyPay',
};

/**
 * Get payment method display text
 */
export function getPaymentMethodText(method: PaymentMethod): string {
  return i18next.t(`billing:history.methodLabels.${PAYMENT_METHOD_KEY[method]}`, { defaultValue: method }) as string;
}

// Export API namespace
export const paymentApi = {
  getCreditPackages,
  getClientKey,
  initiate: initiatePayment,
  verify: verifyPayment,
  refund: refundPayment,
  cancelPending: cancelPendingPayment,
  get: getPayment,
  list: listPayments,
  getBillingSummary,
  formatPriceKrw,
  getPaymentStatusText,
  getPaymentTypeText,
  getPaymentMethodText,
};
