/**
 * useSubscriptionPayment
 * 구독 결제 시작, 409 충돌 처리, 대기 결제 취소 로직 (#424, #850)
 */

import { useState, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  subscriptionApi,
  paymentApi,
  type Subscription,
  type SubscriptionPlan,
  type BillingInterval,
} from '@/lib/api';
import { logger } from '@/lib/logger';
import { usePaymentVerification } from './usePaymentVerification';
import { startPaymentCheckout } from './usePaymentCheckout';

export type { SubscriptionPlan, BillingInterval };

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PaymentError {
  message: string;
}

export interface SubscriptionPendingConflict {
  plan: SubscriptionPlan;
  interval: BillingInterval;
}

export interface UseSubscriptionPaymentReturn {
  // Subscription state
  subscription: Subscription | null;
  isLoading: boolean;
  fetchSubscription: () => Promise<void>;

  // Payment state
  paymentError: PaymentError | null;
  setPaymentError: (error: PaymentError | null) => void;
  subscriptionPendingConflict: SubscriptionPendingConflict | null;
  setSubscriptionPendingConflict: (conflict: SubscriptionPendingConflict | null) => void;
  isCancelingSubscriptionPending: boolean;
  isChangingPlan: boolean;

  // Trial state
  showTrialCta: boolean;
  setShowTrialCta: (show: boolean) => void;
  isStartingTrial: boolean;

  // Payment result flags (from URL)
  paymentFailed: boolean;
  verified: boolean;
  verifiedPaymentType: string | null;
  verificationError: boolean;

  // Handlers
  initiateSubscriptionPayment: (plan: SubscriptionPlan, interval: BillingInterval) => Promise<void>;
  handleCancelSubscriptionPendingAndRetry: () => Promise<void>;
  handleStartTrial: () => Promise<void>;
  /** #850: 무료 플랜 전환 (#542: any 제거) */
  handleFreePlanChange: (
    plan: SubscriptionPlan,
    interval: BillingInterval,
    onSuccess?: () => void,
  ) => void;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useSubscriptionPayment(): UseSubscriptionPaymentReturn {
  const { t } = useTranslation('billing');
  const [searchParams, setSearchParams] = useSearchParams();

  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // #1020: Trial CTA — Free 플랜 유저에게 Pro 체험 유도
  const [showTrialCta, setShowTrialCta] = useState(false);
  const [isStartingTrial, setIsStartingTrial] = useState(false);
  const [paymentError, setPaymentError] = useState<PaymentError | null>(null);
  // #424: 409 pending conflict 추적
  const [subscriptionPendingConflict, setSubscriptionPendingConflict] =
    useState<SubscriptionPendingConflict | null>(null);
  const [isCancelingSubscriptionPending, setIsCancelingSubscriptionPending] = useState(false);
  // #850: 무료 플랜 전환 중 중복 클릭 방지
  const [isChangingPlan, setIsChangingPlan] = useState(false);

  // URL params
  const paymentFailed = searchParams.get('success') === 'false';
  const verified = searchParams.get('verified') === 'true';
  const verifiedPaymentType = searchParams.get('type');
  const verificationError = searchParams.get('error') === 'verification_failed';

  // Fetch subscription
  const fetchSubscription = useCallback(async () => {
    try {
      const data = await subscriptionApi.getCurrent();
      setSubscription(data);
      // #1020: Check trial eligibility via dedicated API
      try {
        const trialStatus = await subscriptionApi.getTrialStatus();
        setShowTrialCta(trialStatus.canStartTrial);
      } catch {
        // Trial status check failure is non-critical
        setShowTrialCta(false);
      }
    } catch (error) {
      logger.error('Failed to fetch subscription:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // #633: 결제 검증 로직 — usePaymentVerification 훅으로 분리
  usePaymentVerification({
    onSuccess: useCallback((paymentType) => {
      // #406: 결제 성공 시 paymentError 초기화
      setPaymentError(null);
      setSearchParams({
        tab: 'overview',
        verified: 'true',
        ...(paymentType ? { type: paymentType } : {}),
      });
      fetchSubscription();
    }, [setSearchParams, fetchSubscription]),
    onError: useCallback(() => {
      setSearchParams({ tab: 'overview', error: 'verification_failed' });
    }, [setSearchParams]),
  });

  // Initial fetch
  useEffect(() => {
    fetchSubscription();
  }, [fetchSubscription]);

  // #424: 구독 결제 시작 — TossPayments SDK checkout 열기, 409 conflict 처리
  const initiateSubscriptionPayment = useCallback(
    async (plan: SubscriptionPlan, interval: BillingInterval) => {
      const price = interval === 'yearly' ? plan.yearlyPriceKrw : plan.monthlyPriceKrw;
      try {
        const result = await startPaymentCheckout({
          dto: {
            type: 'subscription',
            amount: price,
            subscriptionId: subscription?.id,
          },
          successUrl: `${window.location.origin}/billing?tab=overview&success=true&type=subscription`,
          failUrl: `${window.location.origin}/billing?tab=plans&success=false`,
        });

        if (result.ok) {
          return;
        }

        if (result.reason === 'pending-conflict') {
          setSubscriptionPendingConflict({ plan, interval });
          setPaymentError(null);
          return;
        }

        logger.error('Failed to initiate subscription payment:', result.error);
        setPaymentError({ message: t('payment.initiateFailed') });
      } catch (error) {
        logger.error('Failed to initiate subscription payment:', error);
        setPaymentError({ message: t('payment.initiateFailed') });
      }
    },
    [subscription, t],
  );

  // #424: 대기 결제 취소 후 재시도
  const handleCancelSubscriptionPendingAndRetry = useCallback(async () => {
    if (!subscriptionPendingConflict) return;
    setIsCancelingSubscriptionPending(true);
    try {
      await paymentApi.cancelPending();
      const { plan, interval } = subscriptionPendingConflict;
      setSubscriptionPendingConflict(null);
      await initiateSubscriptionPayment(plan, interval);
    } catch (error) {
      logger.error('Failed to cancel pending subscription payment:', error);
      setPaymentError({ message: t('payment.cancelPendingFailed') });
    } finally {
      setIsCancelingSubscriptionPending(false);
    }
  }, [subscriptionPendingConflict, initiateSubscriptionPayment, t]);

  // #850: Free plan switch — 중복 클릭 방지
  const handleFreePlanChange = useCallback(
    (plan: SubscriptionPlan, interval: BillingInterval, onSuccess?: () => void) => {
      if (isChangingPlan) return;
      setIsChangingPlan(true);
      subscriptionApi
        .changePlan({ newPlanType: plan.type, billingInterval: interval })
        .then(() => {
          fetchSubscription();
          onSuccess?.();
        })
        .catch((error: unknown) => {
          logger.error('Failed to cancel subscription:', error);
          setPaymentError({ message: t('subscription.errors.planChangeFailed') });
        })
        .finally(() => setIsChangingPlan(false));
    },
    [isChangingPlan, fetchSubscription, t],
  );

  // Trial start
  const handleStartTrial = useCallback(async () => {
    setIsStartingTrial(true);
    try {
      // #1020: 14-day Pro trial via subscription API
      await subscriptionApi.startTrial(14);
      setShowTrialCta(false);
      await fetchSubscription();
    } catch (error) {
      logger.error('Failed to start trial:', error);
      setPaymentError({ message: t('subscription.errors.trialFailed') });
    } finally {
      setIsStartingTrial(false);
    }
  }, [fetchSubscription, t]);

  return {
    subscription,
    isLoading,
    fetchSubscription,
    paymentError,
    setPaymentError,
    subscriptionPendingConflict,
    setSubscriptionPendingConflict,
    isCancelingSubscriptionPending,
    isChangingPlan,
    showTrialCta,
    setShowTrialCta,
    isStartingTrial,
    paymentFailed,
    verified,
    verifiedPaymentType,
    verificationError,
    initiateSubscriptionPayment,
    handleCancelSubscriptionPendingAndRetry,
    handleStartTrial,
    handleFreePlanChange,
  };
}
