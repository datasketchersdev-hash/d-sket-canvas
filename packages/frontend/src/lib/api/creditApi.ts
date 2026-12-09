/**
 * Credit API — 크레딧 잔액, 거래 내역, 사용량, 구매
 */

import { api } from './client';
import type {
  CreditBalance,
  TransactionParams,
  TransactionList,
  UsageStats,
} from '@/types/ai';

export const creditApi = {
  getBalance: async (): Promise<CreditBalance> => {
    return api.get<CreditBalance>('/credits/balance');
  },

  getTransactions: async (params?: TransactionParams): Promise<TransactionList> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.set('page', String(params.page));
    if (params?.limit) queryParams.set('limit', String(params.limit));
    if (params?.type) queryParams.set('type', params.type);
    const query = queryParams.toString();
    return api.get<TransactionList>(`/credits/transactions${query ? `?${query}` : ''}`);
  },

  getUsage: async (period: 'day' | 'week' | 'month'): Promise<UsageStats> => {
    return api.get<UsageStats>(`/credits/usage?period=${period}`);
  },

  getPurchaseOptions: async (): Promise<
    { id: string; credits: number; price: number; currency: string; bonus?: number }[]
  > => {
    const response = await api.get<{
      options: { id: string; credits: number; price: number; currency: string; bonus?: number }[];
    }>('/credits/purchase-options');
    return response.options;
  },

  createPaymentIntent: async (optionId: string): Promise<{ clientSecret: string }> => {
    return api.post<{ clientSecret: string }>('/credits/purchase', { optionId });
  },
};
