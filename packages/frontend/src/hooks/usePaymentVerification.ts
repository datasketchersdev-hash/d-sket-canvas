/**
 * usePaymentVerification — 결제 콜백 URL 파라미터 파싱 + 검증 훅 (#633)
 *
 * Billing.tsx / useSubscriptionPayment 에 인라인 상태 기계로 구현돼 있던
 * TossPayments 결제 검증 흐름을 단일 훅으로 분리.
 *
 * 흐름:
 *   1. URL ?success=true&paymentKey=…&orderId=…&amount=…&type=… 파싱
 *   2. 파라미터 유효성 검증 (#399)
 *   3. paymentApi.verify() 호출
 *   4. 409 (이미 완료) → 성공 처리
 *   5. 결과에 따라 onSuccess / onError 콜백 호출
 */

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { paymentApi } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import { logger } from '@/lib/logger';

// ─── Types ───────────────────────────────────────────────────────────────────

/** URL ?type= 파라미터로 올 수 있는 결제 타입 */
type PaymentCallbackType = 'subscription' | 'credit_purchase';

const VALID_PAYMENT_TYPES: PaymentCallbackType[] = ['subscription', 'credit_purchase'];

export interface UsePaymentVerificationOptions {
  /** 검증 성공(또는 409 already-completed) 시 호출 */
  onSuccess: (paymentType: PaymentCallbackType | null) => void;
  /** 검증 실패 시 호출 */
  onError: () => void;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * TossPayments 리다이렉트 콜백을 처리한다.
 * URL 파라미터를 파싱·검증하고 서버 verify API를 호출한다.
 * 결과는 onSuccess / onError 콜백으로 전달한다.
 *
 * 렌더링 중 중복 실행을 막기 위해 내부적으로 ref 가드를 사용한다.
 */
export function usePaymentVerification({
  onSuccess,
  onError,
}: UsePaymentVerificationOptions): void {
  const [searchParams] = useSearchParams();
  const verifyCalledRef = useRef(false);

  // URL 파라미터 추출
  const paymentSuccess = searchParams.get('success') === 'true';
  const paymentKey = searchParams.get('paymentKey');
  const orderId = searchParams.get('orderId');
  const amount = searchParams.get('amount');
  const rawType = searchParams.get('type');
  const paymentType: PaymentCallbackType | null =
    rawType !== null && VALID_PAYMENT_TYPES.includes(rawType as PaymentCallbackType)
      ? (rawType as PaymentCallbackType)
      : null;

  useEffect(() => {
    if (!paymentSuccess || !paymentKey || !orderId || !amount) return;
    if (verifyCalledRef.current) return;
    verifyCalledRef.current = true;

    async function run() {
      // #399: 파라미터 유효성 검증
      const parsedAmount = parseInt(amount!, 10);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        logger.error('Invalid payment amount in callback:', amount);
        onError();
        return;
      }
      if (paymentKey!.length < 10 || orderId!.length < 4) {
        logger.error('Invalid payment callback params: paymentKey or orderId too short');
        onError();
        return;
      }
      if (rawType !== null && paymentType === null) {
        logger.error('Invalid paymentType in callback:', rawType);
        onError();
        return;
      }

      try {
        await paymentApi.verify({ paymentKey: paymentKey!, orderId: orderId!, amount: parsedAmount });
        onSuccess(paymentType);
      } catch (error: unknown) {
        // 409 = already completed — 성공으로 처리
        if (error instanceof ApiError && error.status === 409) {
          onSuccess(paymentType);
          return;
        }
        logger.error('Payment verification failed:', error);
        onError();
      }
    }

    run();
  }, [paymentSuccess, paymentKey, orderId, amount, rawType, paymentType, onSuccess, onError]);
}
