import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '@/lib/api/client';
import { betaApi } from '@/lib/api/beta';
import type { BetaStatus, BetaSurveySubmission } from '@/types/beta';
import { clearPendingBetaCoupon, getPendingBetaCoupon } from '@/lib/betaCoupon';
import { trackFunnelEvent } from '@/lib/analytics';
import { useAuthStore, useUser } from '@/store/authStore';
import { betaStatusKey, useBetaStatus } from '@/hooks/useBetaStatus';

const couponErrorKeys: Readonly<Record<string, string>> = {
  BETA_COUPON_INVALID: 'beta.couponErrors.invalid',
  BETA_COUPON_EXPIRED: 'beta.couponErrors.expired',
  BETA_COUPON_EXHAUSTED: 'beta.couponErrors.exhausted',
  BETA_COUPON_USED: 'beta.couponErrors.used',
  BETA_DISABLED: 'beta.couponErrors.disabled',
};

function couponErrorKey(error: unknown): string | undefined {
  if (error instanceof ApiError && error.code && Object.prototype.hasOwnProperty.call(couponErrorKeys, error.code)) {
    return couponErrorKeys[error.code];
  }
}

function isCurrentAccount(accountId: string): boolean {
  const auth = useAuthStore.getState();
  return auth.isAuthenticated && auth.user?.id === accountId;
}

interface ClaimCoupon {
  accountId: string;
  code: string;
  fromLink: boolean;
}

interface SubmitSurvey {
  accountId: string;
  submission: BetaSurveySubmission;
}

export function useBetaHomeVM() {
  const accountId = useUser()?.id;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const attemptedAutoCoupon = useRef<string>();
  const { data: status } = useBetaStatus(accountId);

  const coupon = useMutation({
    mutationFn: ({ code }: ClaimCoupon) => betaApi.redeemCoupon(code),
    onMutate: ({ accountId }) => queryClient.cancelQueries({ queryKey: betaStatusKey(accountId) }),
    onSuccess: (next, { accountId }) => {
      queryClient.setQueryData<BetaStatus>(betaStatusKey(accountId), (current) => ({
        ...next,
        surveyStatus: current?.surveyStatus ?? next.surveyStatus,
      }));
      if (isCurrentAccount(accountId) && next.couponRedeemed) {
        clearPendingBetaCoupon();
        trackFunnelEvent('coupon_claimed');
      }
    },
    onError: (error, { accountId, fromLink }) => {
      if (!isCurrentAccount(accountId)) return;
      if (fromLink && couponErrorKey(error)) clearPendingBetaCoupon();
      if (error instanceof ApiError && ['BETA_COUPON_USED', 'BETA_DISABLED'].includes(error.code ?? '')) {
        void queryClient.invalidateQueries({ queryKey: betaStatusKey(accountId) });
      }
    },
  });
  const redeem = coupon.mutate;
  useEffect(() => {
    if (!accountId || !status?.enabled || coupon.isPending) return;
    if (status.couponRedeemed) {
      clearPendingBetaCoupon();
      return;
    }
    const code = getPendingBetaCoupon();
    if (!code || attemptedAutoCoupon.current === `${accountId}:${code}`) return;
    attemptedAutoCoupon.current = `${accountId}:${code}`;
    redeem({ accountId, code, fromLink: true });
  }, [accountId, status, coupon.isPending, redeem]);

  const survey = useMutation({
    mutationFn: ({ submission }: SubmitSurvey) => betaApi.submitSurvey(submission),
    onMutate: ({ accountId }) => queryClient.cancelQueries({ queryKey: betaStatusKey(accountId) }),
    onSuccess: (next, { accountId, submission }) => {
      queryClient.setQueryData<BetaStatus>(betaStatusKey(accountId), (current) => (
        current ? { ...current, surveyStatus: next.surveyStatus } : next
      ));
      if (isCurrentAccount(accountId) && !submission.skipped && next.surveyStatus === 'answered') {
        trackFunnelEvent('survey_submitted');
      }
    },
  });

  const meeting = useMutation({
    mutationFn: (_accountId: string) => betaApi.welcomeCanvas(),
    onSuccess: ({ canvasId }, accountId) => {
      if (isCurrentAccount(accountId)) {
        navigate(`/canvas/${canvasId}`, { state: { openBetaMeeting: true } });
      }
    },
  });

  const couponError = couponErrorKey(coupon.error);
  const showRetryCouponLink = coupon.isError && coupon.variables?.fromLink === true && !couponError;

  return {
    accountId,
    status,
    couponPending: coupon.isPending,
    couponApplied: coupon.isSuccess && coupon.data.couponRedeemed,
    couponError: coupon.isError ? couponError ?? 'beta.couponErrors.request' : undefined,
    clearCouponFeedback: coupon.reset,
    showRetryCouponLink,
    redeemCoupon(code: string) {
      if (accountId && !coupon.isPending) redeem({ accountId, code, fromLink: false });
    },
    retryCouponLink() {
      const code = getPendingBetaCoupon();
      if (accountId && code && !coupon.isPending) redeem({ accountId, code, fromLink: true });
    },
    surveyPending: survey.isPending,
    surveyError: survey.isError,
    submitSurvey(submission: BetaSurveySubmission) {
      if (accountId && !survey.isPending) survey.mutate({ accountId, submission });
    },
    meetingPending: meeting.isPending,
    meetingError: meeting.isError,
    openMeeting() {
      if (accountId && !meeting.isPending) meeting.mutate(accountId);
    },
  };
}
