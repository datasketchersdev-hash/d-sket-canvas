/**
 * useInvitation — #544 초대 수락 페이지 API 로직 훅
 *
 * InvitationAccept 페이지에서 추출한 API/상태 로직:
 * - token 유효성 검증 (#413 TOKEN_REGEX)
 * - invitation 조회 (permissionApi.getInvitation)
 * - accept: 인증 여부 확인 후 수락 → 리다이렉트
 * - decline: 거절 → 홈 리다이렉트
 * - inFlightRef: 동시 더블서밋 방지 (#882)
 * - redirectTimeoutRef: 언마운트 시 타임아웃 정리 (#883)
 * - already-accepted 감지 (#884)
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { permissionApi } from '@/lib/api/permission';
import { useAuthStore, useIsAuthenticated } from '@/store/authStore';
import { toast } from '@/hooks/mvvm/useToastVM';
import type { Invitation } from '@/types/permission';

export type ActionResult = 'accepted' | 'declined' | 'already-accepted' | null;

export interface UseInvitationReturn {
  invitation: Invitation | null;
  isLoading: boolean;
  error: string | null;
  isAccepting: boolean;
  isDeclining: boolean;
  actionResult: ActionResult;
  handleAccept: () => Promise<void>;
  handleDecline: () => Promise<void>;
}

// #623: token UUID 형식 검증 — RFC 4122 UUID만 허용, 비정상 토큰은 API 호출 전 차단
const TOKEN_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useInvitation(token: string | undefined): UseInvitationReturn {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const isAuthenticated = useIsAuthenticated();
  const { setRedirectPath } = useAuthStore();

  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [actionResult, setActionResult] = useState<ActionResult>(null);

  /** #882: Synchronous in-flight guard to prevent double-submit race condition */
  const inFlightRef = useRef(false);
  /** #883: Track redirect timeout so it can be cleared on unmount */
  const redirectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current !== null) clearTimeout(redirectTimeoutRef.current);
    };
  }, []);

  // Fetch invitation details
  useEffect(() => {
    if (!token || !TOKEN_REGEX.test(token)) {
      setError(t('invitation.invalidLink'));
      setIsLoading(false);
      return;
    }

    const fetchInvitation = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await permissionApi.getInvitation(token);
        setInvitation(response.invitation);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('invitation.failedToLoad'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchInvitation();
  }, [token, t]);

  // Handle accept
  const handleAccept = useCallback(async () => {
    if (!token || !TOKEN_REGEX.test(token) || inFlightRef.current) return;

    // Redirect to login if not authenticated
    if (!isAuthenticated) {
      setRedirectPath(`/invite/${token}`);
      navigate('/auth/login');
      return;
    }

    inFlightRef.current = true;
    setIsAccepting(true);
    setError(null);

    try {
      await permissionApi.acceptInvitation(token);
      setActionResult('accepted');

      // Redirect after brief delay so user sees the success state
      redirectTimeoutRef.current = setTimeout(() => {
        if (invitation?.type === 'workspace' && invitation.workspaceId) {
          navigate(`/workspace/${invitation.workspaceId}`);
        } else if (invitation?.type === 'team' && invitation.workspaceId) {
          navigate(`/workspace/${invitation.workspaceId}/teams/${invitation.teamId}`);
        } else if (invitation?.type === 'canvas' && invitation.canvasId) {
          navigate(`/canvas/${invitation.canvasId}`);
        } else {
          navigate('/?from=invite'); // #1060: skip WelcomeModal for invite users
        }
      }, 500);
    } catch (err) {
      // #884: 이미 수락된 초대 — 409 Conflict 또는 'already' 포함 메시지 감지
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (status === 409 || msg.includes('already') || msg.includes('이미')) {
        setActionResult('already-accepted');
      } else {
        const message = err instanceof Error ? err.message : t('invitation.failedToAccept');
        setError(message);
        toast.error(t('invitation.failedToAccept'), message);
      }
    } finally {
      inFlightRef.current = false;
      setIsAccepting(false);
    }
  }, [token, isAuthenticated, invitation, navigate, setRedirectPath, t]);

  // Handle decline
  const handleDecline = useCallback(async () => {
    if (!token || !TOKEN_REGEX.test(token) || !isAuthenticated || inFlightRef.current) return;

    inFlightRef.current = true;
    setIsDeclining(true);
    setError(null);

    try {
      await permissionApi.declineInvitation(token);
      setActionResult('declined');

      // Redirect after brief delay so user sees the declined state
      redirectTimeoutRef.current = setTimeout(() => {
        navigate('/?from=invite'); // #1060: skip WelcomeModal for invite users
      }, 500);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('invitation.failedToDecline');
      setError(message);
      toast.error(t('invitation.failedToDecline'), message);
    } finally {
      inFlightRef.current = false;
      setIsDeclining(false);
    }
  }, [token, isAuthenticated, navigate, t]);

  return {
    invitation,
    isLoading,
    error,
    isAccepting,
    isDeclining,
    actionResult,
    handleAccept,
    handleDecline,
  };
}
