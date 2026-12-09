/**
 * BillingHistory Component
 * Displays payment history with filtering and pagination
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Receipt,
  ExternalLink,
  ChevronDown,
  Calendar,
  Filter,
  Loader2,
  CreditCard,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import {
  paymentApi,
  type Payment,
  type PaymentStatus,
  type PaymentType,
  type QueryPaymentsDto,
} from '@/lib/api';
import { logger } from '@/lib/logger';

export interface BillingHistoryProps {
  className?: string;
  initialLimit?: number;
}

// Status colors
const STATUS_COLORS: Record<PaymentStatus, string> = {
  pending: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300',
  processing: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300',
  completed: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300',
  failed: 'bg-error-100 dark:bg-error-900/30 text-error-700 dark:text-error-300',
  canceled: 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300',
  refunded: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300',
  disputed: 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300',
};

export const BillingHistory = memo(function BillingHistory({
  className,
  initialLimit = 10,
}: BillingHistoryProps) {
  const { t } = useTranslation('billing');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalAmount, setTotalAmount] = useState(0);
  const [total, setTotal] = useState(0);

  // Filters
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<PaymentType | ''>('');
  const [showFilters, setShowFilters] = useState(false);

  // Fetch payments
  const fetchPayments = useCallback(
    async (pageNum = 1) => {
      setIsLoading(true);
      setFetchError(null);
      try {
        const query: QueryPaymentsDto = {
          page: pageNum,
          limit: initialLimit,
        };

        if (statusFilter) query.status = statusFilter;
        if (typeFilter) query.type = typeFilter;

        const response = await paymentApi.list(query);
        setPayments(response.items);
        setTotalPages(response.totalPages);
        setTotalAmount(response.totalAmount);
        setTotal(response.total);
        setPage(pageNum);
      } catch (error) {
        logger.error('Failed to fetch payments:', error);
        // #395: 에러 표시 일관성 — BillingHistory도 인라인 에러 메시지 표시
        setFetchError(t('history.loadError'));
      } finally {
        setIsLoading(false);
      }
    },
    [initialLimit, statusFilter, typeFilter, t]
  );

  // Initial fetch and filter changes
  useEffect(() => {
    fetchPayments(1);
  }, [fetchPayments]);

  // Format date
  const formatDate = useCallback((dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }, []);

  // Get payment icon
  const getPaymentIcon = useCallback((type: PaymentType) => {
    switch (type) {
      case 'subscription':
        return RefreshCw;
      case 'credit_purchase':
        return CreditCard;
      case 'refund':
        return Receipt;
      default:
        return Receipt;
    }
  }, []);

  return (
    <div className={cn('w-full', className)}>
      {/* #395: 에러 표시 일관성 */}
      {fetchError && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-error-50 border border-error-200 px-4 py-3 text-sm text-error-700">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          <span>{fetchError}</span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-error-600 hover:text-error-700"
            onClick={() => fetchPayments(page)}
          >
            {t('common:retry')}
          </Button>
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('history.title')}
          </h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('history.totalSummary', { count: total, amount: paymentApi.formatPriceKrw(totalAmount) })}
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          className={cn(showFilters && 'bg-[var(--color-bg-secondary)]')}
        >
          <Filter className="h-4 w-4 mr-1" />
          {t('history.filters')}
          <ChevronDown
            className={cn(
              'h-4 w-4 ml-1 transition-transform',
              showFilters && 'rotate-180'
            )}
          />
        </Button>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="mb-4 flex flex-wrap gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-4">
          <div className="flex items-center gap-2">
            <label className="text-sm text-[var(--color-text-secondary)]">
              {t('history.status')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PaymentStatus | '')}
              className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm"
            >
              <option value="">{t('history.all')}</option>
              <option value="completed">{t('history.statusLabels.completed')}</option>
              <option value="pending">{t('history.statusLabels.pending')}</option>
              <option value="processing">{t('history.statusLabels.processing')}</option>
              <option value="failed">{t('history.statusLabels.failed')}</option>
              <option value="refunded">{t('history.statusLabels.refunded')}</option>
              <option value="canceled">{t('history.statusLabels.canceled')}</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm text-[var(--color-text-secondary)]">
              {t('history.type')}
            </label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as PaymentType | '')}
              className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm"
            >
              <option value="">{t('history.all')}</option>
              <option value="subscription">{t('history.typeLabels.subscription')}</option>
              <option value="credit_purchase">{t('history.typeLabels.creditPurchase')}</option>
              <option value="addon">{t('history.typeLabels.addon')}</option>
              <option value="refund">{t('history.typeLabels.refund')}</option>
            </select>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStatusFilter('');
              setTypeFilter('');
            }}
          >
            {t('common:reset')}
          </Button>
        </div>
      )}

      {/* Payment list */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
        </div>
      ) : payments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] py-12">
          <Receipt className="h-12 w-12 text-[var(--color-text-tertiary)]" />
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]">
            {t('history.noHistory')}
          </p>
        </div>
      ) : (
        <div className="-mx-4 sm:mx-0 overflow-x-auto rounded-2xl border border-[var(--glass-border)] shadow-xl">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
                <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('history.columns.paymentInfo')}
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('history.columns.status')}
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('history.columns.amount')}
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('history.columns.date')}
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wider">
                  {t('history.columns.receipt')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {payments.map((payment) => {
                const Icon = getPaymentIcon(payment.type);
                const statusText = paymentApi.getPaymentStatusText(payment.status);
                const typeText = paymentApi.getPaymentTypeText(payment.type);

                return (
                  <tr key={payment.id} className="hover:bg-[var(--color-bg-secondary)]">
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            'flex h-9 w-9 items-center justify-center rounded-lg',
                            payment.type === 'subscription'
                              ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400'
                              : payment.type === 'refund'
                              ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'
                              : 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div>
                          <p className="font-medium text-[var(--color-text-primary)]">
                            {payment.description || typeText}
                          </p>
                          <p className="text-xs text-[var(--color-text-tertiary)]">
                            {payment.method ? paymentApi.getPaymentMethodText(payment.method) : payment.gateway}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                          STATUS_COLORS[payment.status]
                        )}
                      >
                        {statusText}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <span
                        className={cn(
                          'font-medium',
                          payment.type === 'refund'
                            ? 'text-error-600'
                            : 'text-[var(--color-text-primary)]'
                        )}
                      >
                        {payment.type === 'refund' ? '-' : ''}
                        {paymentApi.formatPriceKrw(payment.amount)}
                      </span>
                      {payment.refundedAmount > 0 && payment.type !== 'refund' && (
                        <p className="text-xs text-error-500">
                          -{paymentApi.formatPriceKrw(payment.refundedAmount)} {t('history.refund')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <div className="flex items-center justify-end gap-1 text-[var(--color-text-secondary)]">
                        <Calendar className="h-3.5 w-3.5" />
                        <span className="text-sm">{formatDate(payment.createdAt)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right">
                      {/* #393: pending/failed 결제 액션 CTA */}
                      {payment.status === 'failed' ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-error-500 flex-shrink-0" />
                          <a
                            href="/billing?tab=plans"
                            className="text-xs text-error-600 hover:text-error-700 hover:underline"
                          >
                            {t('history.action.retryPayment')}
                          </a>
                        </div>
                      ) : payment.status === 'pending' ? (
                        <span className="text-xs text-warning-600">
                          {t('history.action.pendingDesc')}
                        </span>
                      ) : payment.receiptUrl ? (
                        <a
                          href={payment.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-primary-500 hover:text-primary-600"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      ) : (
                        <span className="text-[var(--color-text-tertiary)]">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3">
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('common:pagination.page', { current: page, total: totalPages })}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchPayments(page - 1)}
                  disabled={page === 1 || isLoading}
                >
                  {t('common:previous')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchPayments(page + 1)}
                  disabled={page === totalPages || isLoading}
                >
                  {t('common:next')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default BillingHistory;
