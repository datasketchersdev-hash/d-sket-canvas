/**
 * CreditPurchase Component
 * Displays credit packages for purchase
 */

import { memo, useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Coins, Sparkles, Gift, Loader2, Check, AlertTriangle, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Badge, buttonVariants } from '@d-sket/design-system';
import {
  paymentApi,
  type CreditPackage,
} from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { logger } from '@/lib/logger';
import { startPaymentCheckout } from '@/hooks/usePaymentCheckout';

/** 기술적 에러 메시지를 사용자 친화적 메시지로 변환 */
function mapPaymentErrorMessage(error: unknown, t: (key: string) => string): string {
  if (!(error instanceof Error)) {
    return t('payment.unknownError');
  }
  const msg = error.message || '';
  if (msg.includes('Payment service unavailable') || msg.includes('service unavailable')) {
    return t('payment.serviceUnavailable');
  }
  if (msg.includes('Payment already completed')) {
    // 중복 verify — 실제로는 성공이므로 빈 문자열 반환해 호출부에서 성공 처리
    return '';
  }
  return msg || t('payment.genericError');
}

export interface CreditPurchaseProps {
  className?: string;
  onPurchase?: (packageItem: CreditPackage) => void;
  onError?: (error: Error) => void;
}

export const CreditPurchase = memo(function CreditPurchase({
  className,
  onPurchase,
  onError,
}: CreditPurchaseProps) {
  const { t } = useTranslation('billing');

  // #1317 E-3: React Query로 마이그레이션 — isMounted/cleanup 무료, 캐시 공유
  const {
    data: packages = [],
    isLoading,
    isError: loadError,
    error: loadErrorObj,
  } = useQuery<CreditPackage[]>({
    queryKey: queryKeys.payment.creditPackages(),
    queryFn: () => paymentApi.getCreditPackages(),
  });

  // onError 콜백은 useQuery v5에서 제거됨 — useEffect로 부수효과 실행
  useEffect(() => {
    if (loadError && loadErrorObj) {
      logger.error('Failed to fetch credit packages:', loadErrorObj);
      onError?.(loadErrorObj as Error);
    }
  }, [loadError, loadErrorObj, onError]);

  const [selectedPackage, setSelectedPackage] = useState<string | null>(null);
  const [isPurchasing, setIsPurchasing] = useState(false);
  /** 이전 결제가 진행 중일 때(409) 취소 대기 상태 */
  const [hasPendingConflict, setHasPendingConflict] = useState(false);
  const [isCancelingPending, setIsCancelingPending] = useState(false);
  /** 재시도할 패키지 (409 후 취소 완료 시 바로 재시도) */
  const [retryPackage, setRetryPackage] = useState<CreditPackage | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  // Calculate price per credit
  const getPricePerCredit = useCallback((pkg: CreditPackage) => {
    const totalCredits = pkg.credits + pkg.bonusCredits;
    return Math.floor(pkg.priceKrw / totalCredits);
  }, []);

  // Get discount percentage compared to base package
  const getDiscount = useCallback(
    (pkg: CreditPackage) => {
      if (packages.length === 0) return 0;

      const basePackage = packages[0];
      if (!basePackage) return 0;

      const basePricePerCredit = basePackage.priceKrw / basePackage.credits;
      const currentPricePerCredit = pkg.priceKrw / (pkg.credits + pkg.bonusCredits);

      return Math.round((1 - currentPricePerCredit / basePricePerCredit) * 100);
    },
    [packages]
  );

  // Handle purchase — uses TossPayments JS SDK redirect flow
  const handlePurchase = useCallback(
    async (pkg: CreditPackage) => {
      setSelectedPackage(pkg.id);
      setIsPurchasing(true);
      setPurchaseError(null);
      setHasPendingConflict(false);

      const result = await startPaymentCheckout({
        dto: {
          type: 'credit_purchase',
          amount: pkg.priceKrw,
          credits: pkg.credits,
        },
        successUrl: `${window.location.origin}/billing?tab=overview&success=true&type=credit_purchase`,
        failUrl: `${window.location.origin}/billing?tab=credits&success=false`,
      });

      if (result.ok) {
        onPurchase?.(pkg);
        return;
      }

      if (result.reason === 'pending-conflict') {
        // 이전 결제가 진행 중 — 취소 UI 표시
        setHasPendingConflict(true);
        setRetryPackage(pkg);
      } else {
        logger.error('Failed to initiate payment:', result.error);
        const friendlyMsg = mapPaymentErrorMessage(result.error, t);
        if (friendlyMsg) {
          // 빈 문자열이면 'already completed'로 성공 처리 — 에러 숨김
          setPurchaseError(friendlyMsg);
        }
        onError?.(result.error as Error);
      }

      setIsPurchasing(false);
      setSelectedPackage(null);
    },
    [onPurchase, onError, t]
  );

  // handlePurchase의 최신 참조를 ref로 유지 — stale closure 방지
  const handlePurchaseRef = useRef(handlePurchase);
  useEffect(() => {
    handlePurchaseRef.current = handlePurchase;
  }, [handlePurchase]);

  // 취소 후 재시도 핸들러
  const handleCancelPendingAndRetry = useCallback(async () => {
    setIsCancelingPending(true);
    try {
      await paymentApi.cancelPending();
      setHasPendingConflict(false);
      setPurchaseError(null);
      // 취소 성공 후 저장된 패키지로 바로 재시도
      if (retryPackage) {
        const pkg = retryPackage;
        setRetryPackage(null);
        // 짧은 마이크로태스크 큐 뒤에 실행해 state 정리 후 재시도
        // ref를 통해 최신 handlePurchase를 참조 — deps 배열에 handlePurchase 불필요
        setTimeout(() => handlePurchaseRef.current(pkg), 0);
      }
    } catch (error) {
      logger.error('Failed to cancel pending payment:', error);
      setPurchaseError(t('payment.cancelPendingFailed'));
    } finally {
      setIsCancelingPending(false);
    }
  }, [retryPackage, t]);

  if (isLoading) {
    return (
      <div className={cn('flex items-center justify-center py-12', className)}>
        <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={cn('flex flex-col items-center justify-center py-12 gap-3', className)}>
        <AlertTriangle className="h-10 w-10 text-error-500" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--color-text-primary)]">
          {t('credits.loadError')}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {t('credits.loadErrorDesc')}
        </p>
      </div>
    );
  }

  return (
    <div className={cn('w-full', className)}>
      {/* Header */}
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-100 dark:bg-primary-900/30">
          <Coins className="h-6 w-6 text-primary-600 dark:text-primary-400" />
        </div>
        <h2 className="text-xl font-bold text-[var(--color-text-primary)]">
          {t('credits.title')}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
          {t('credits.subtitle')}
        </p>
      </div>

      {/* 409 Pending conflict 취소 배너 */}
      {hasPendingConflict && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-warning-200 dark:border-warning-800 bg-warning-50 dark:bg-warning-900/20 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-500" aria-hidden="true" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-warning-800 dark:text-warning-300">
                {t('payment.pendingConflictTitle')}
              </p>
              <p className="mt-1 text-xs text-warning-700 dark:text-warning-400">
                {t('payment.pendingConflictDescGeneric')}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 border-warning-300 text-warning-700 hover:bg-warning-100"
              onClick={handleCancelPendingAndRetry}
              disabled={isCancelingPending}
            >
              {isCancelingPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('payment.cancelingPending')}
                </>
              ) : (
                <>
                  <XCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('payment.cancelAndRetry')}
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-warning-600 hover:bg-warning-100"
              onClick={() => {
                setHasPendingConflict(false);
                setRetryPackage(null);
              }}
              disabled={isCancelingPending}
            >
              {t('payment.close')}
            </Button>
          </div>
        </div>
      )}

      {/* 일반 에러 메시지 배너 */}
      {purchaseError && !hasPendingConflict && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-error-200 dark:border-error-800 bg-error-50 dark:bg-error-900/20 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error-500" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-sm text-error-700 dark:text-error-300">{purchaseError}</p>
          </div>
          <button
            type="button"
            className="text-error-400 hover:text-error-600"
            onClick={() => setPurchaseError(null)}
            aria-label={t('payment.closeError')}
          >
            <XCircle className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Packages grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {packages.map((pkg) => {
          const discount = getDiscount(pkg);
          const pricePerCredit = getPricePerCredit(pkg);
          const isSelected = selectedPackage === pkg.id;
          const isPurchasingThis = isSelected && isPurchasing;

          return (
            <button
              key={pkg.id}
              type="button"
              disabled={isPurchasing}
              aria-pressed={isSelected}
              className={cn(
                'relative flex flex-col rounded-xl border-2 p-5 transition-all cursor-pointer text-left w-full',
                'focus-visible:outline-none',
                pkg.isPopular
                  ? 'border-[var(--color-button-selected-border)] shadow-lg'
                  : 'border-[var(--color-border)] hover:border-[var(--color-border-strong)]',
                isSelected && !pkg.isPopular && 'border-[var(--color-button-selected-border)]'
              )}
              onClick={() => handlePurchase(pkg)}
            >
              {/* Popular badge */}
              {pkg.isPopular && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                  <Badge variant="solid-primary" className="whitespace-nowrap">{t('credits.mostPopular')}</Badge>
                </div>
              )}

              {/* Discount badge */}
              {discount > 0 && (
                <div className="absolute -top-2.5 right-3">
                  <Badge variant="solid-success">{t('credits.discount', { percent: discount })}</Badge>
                </div>
              )}

              {/* Credits */}
              <div className="mb-4 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Sparkles className="h-5 w-5 text-primary-500" />
                  <span className="text-2xl font-bold text-[var(--color-text-primary)]">
                    {pkg.credits.toLocaleString()}
                  </span>
                </div>
                <span className="text-sm text-[var(--color-text-secondary)]">
                  {t('credits.credit')}
                </span>
              </div>

              {/* Bonus */}
              {pkg.bonusCredits > 0 && (
                <div className="mb-4 flex items-center justify-center gap-1.5 rounded-lg bg-success-50 dark:bg-success-900/20 py-1.5 px-2">
                  <Gift className="h-4 w-4 text-success-600" aria-hidden="true" />
                  <span className="text-sm font-medium text-success-700">
                    {t('credits.bonus', { count: pkg.bonusCredits.toLocaleString() })}
                  </span>
                </div>
              )}

              {/* Price */}
              <div className="mb-4 text-center">
                <span className="text-2xl font-bold text-[var(--color-text-primary)]">
                  {paymentApi.formatPriceKrw(pkg.priceKrw)}
                </span>
                <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
                  {t('credits.perCredit', { price: pricePerCredit.toLocaleString() })}
                </p>
              </div>

              {/* Description */}
              {pkg.description && (
                <p className="mb-4 text-center text-xs text-[var(--color-text-secondary)]">
                  {pkg.description}
                </p>
              )}

              {/* Button (visual only — outer button handles interaction) */}
              <div
                aria-hidden="true"
                className={buttonVariants({
                  variant: pkg.isPopular ? 'primary' : 'outline',
                  size: 'sm',
                  className: 'mt-auto w-full',
                })}
              >
                {isPurchasingThis ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('credits.processing')}
                  </>
                ) : (
                  <>
                    <Check className="mr-1 h-4 w-4" />
                    {t('credits.purchase')}
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Note */}
      <p className="mt-6 text-center text-xs text-[var(--color-text-tertiary)]">
        {t('credits.note')}
        <br />
        {t('credits.refundNote')}
      </p>
    </div>
  );
});

export default CreditPurchase;
