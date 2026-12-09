/**
 * useOAuthFlow — OAuth callback auth flow logic
 *
 * Extracted from OAuthCallback.tsx (#720).
 * Handles:
 * - Reading URLSearchParams (error, code, state, provider, success)
 * - Validating params
 * - Calling backend API / verifying auth
 * - Redirecting on success
 * - Setting error state on failure
 * - 15-second timeout guard (#398)
 */

import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/store/authStore';
import { completeGoogleAuth, extractOAuthTokens, getPendingGoogleAuth, type PendingGoogleAuth } from '@/lib/api/auth';
import { trackSignUp } from '@/lib/analytics';
import type { OAuthProvider } from '@/types';
import { usePostLoginRedirect } from '@/hooks/usePostLoginRedirect';

export interface OAuthFlowState {
  isLoading: boolean;
  error: string | null;
  pendingGoogleAuth: PendingGoogleAuth | null;
  completingGoogleAuth: boolean;
  completionError: string | null;
  finishGoogle: (password?: string) => Promise<void>;
}

export function useOAuthFlow(): OAuthFlowState {
  const { t } = useTranslation('common');
  const { provider } = useParams<{ provider: string }>();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pendingGoogleAuth, setPendingGoogleAuth] = useState<PendingGoogleAuth | null>(null);
  const [completingGoogleAuth, setCompletingGoogleAuth] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const completionInFlight = useRef(false);
  const cookieExchange = useRef<Promise<void> | null>(null);
  const attempt = provider === 'google' ? searchParams.get('complete') : null;

  const { handleOAuthCallback, checkAuth, isLoading } = useAuthStore();
  const redirect = usePostLoginRedirect();

  useEffect(() => {
    let isMounted = true;
    // #398: timeout guard — prevent indefinite loading state (memory leak)
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const success = searchParams.get('success');
    const errorParam = searchParams.get('error');
    const errorDescription = searchParams.get('error_description');

    // Handle OAuth error (synchronous — no timeout needed)
    if (errorParam) {
      setError(errorDescription || errorParam || t('oauth.oauthFailed'));
      return () => { isMounted = false; };
    }

    if (attempt) {
      const abort = new AbortController();
      getPendingGoogleAuth(attempt, abort.signal)
        .then((pending) => { if (isMounted) setPendingGoogleAuth(pending); })
        .catch(() => { if (isMounted) setError(t('oauth.authVerifyFailed')); });
      return () => {
        isMounted = false;
        abort.abort();
      };
    }

    // Safety timeout for async flows
    timeoutId = setTimeout(() => {
      if (isMounted) setError(t('oauth.authVerifyFailed'));
    }, 15000);

    // ── Server-side OAuth flow ─────────────────────────────────────────
    // BE set httpOnly cookies → extract via /auth/tokens → checkAuth() validates & loads user
    if (success === 'true') {
      cookieExchange.current ??= (async () => {
        await extractOAuthTokens();
        await checkAuth();
        if (!useAuthStore.getState().isAuthenticated) throw new Error('Unable to verify Google session');
      })();
      const verifyAndRedirect = async () => {
        try {
          await cookieExchange.current;
          if (isMounted) {
            if (timeoutId !== null) clearTimeout(timeoutId);
            redirect();
          }
        } catch {
          if (isMounted) setError(t('oauth.authVerifyFailed'));
        }
      };
      verifyAndRedirect();
      return () => {
        isMounted = false;
        if (timeoutId !== null) clearTimeout(timeoutId);
      };
    }

    // ── Client-side OAuth flow ─────────────────────────────────────────
    // Validate required params
    if (!code || !state) {
      clearTimeout(timeoutId);
      setError(t('oauth.invalidCallback'));
      return () => { isMounted = false; };
    }

    if (provider !== 'github') {
      clearTimeout(timeoutId);
      setError(t('oauth.invalidProvider'));
      return () => { isMounted = false; };
    }

    // #412: handleOAuthCallback exchanges code for tokens, stores them,
    // sets user & isAuthenticated — no separate checkAuth() needed.
    const processCallback = async () => {
      try {
        await handleOAuthCallback(provider as OAuthProvider, code, state);
        if (isMounted) {
          if (timeoutId !== null) clearTimeout(timeoutId);
          redirect();
        }
      } catch (err) {
        if (isMounted) {
          const message =
            err instanceof Error ? err.message : t('oauth.failedToComplete');
          setError(message);
        }
      }
    };

    processCallback();

    return () => {
      isMounted = false;
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [
    provider,
    attempt,
    searchParams,
    handleOAuthCallback,
    checkAuth,
    redirect,
    t,
  ]);

  async function finishGoogle(password?: string): Promise<void> {
    if (!attempt || !pendingGoogleAuth || completionInFlight.current) return;
    completionInFlight.current = true;
    setCompletingGoogleAuth(true);
    setCompletionError(null);
    try {
      const proof = pendingGoogleAuth.mode === 'signup'
        ? { termsVersion: pendingGoogleAuth.termsVersion }
        : { password: password ?? '' };
      const result = await completeGoogleAuth(attempt, proof);
      if (result.createdAccount) trackSignUp('google');
      await checkAuth();
      if (!useAuthStore.getState().isAuthenticated) throw new Error('Unable to verify Google session');
      redirect();
    } catch {
      setCompletionError(t('oauth.authVerifyFailed'));
    } finally {
      completionInFlight.current = false;
      setCompletingGoogleAuth(false);
    }
  }

  return { isLoading, error, pendingGoogleAuth, completingGoogleAuth, completionError, finishGoogle };
}
