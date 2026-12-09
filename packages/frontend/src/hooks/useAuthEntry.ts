import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { getAuthCapabilities } from '@/lib/api/auth';
import { useAuthStore } from '@/store/authStore';

export const GUEST_MEETING_INTENT_KEY = 'canvas:auth-guest-meeting:v1';

export function hasGuestMeetingIntent(): boolean {
  try { return sessionStorage.getItem(GUEST_MEETING_INTENT_KEY) === '1'; } catch { return false; }
}

export function clearGuestMeetingIntent(): void {
  try { sessionStorage.removeItem(GUEST_MEETING_INTENT_KEY); } catch { /* storage unavailable */ }
}

export function safeAuthReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || /^\/[/\\]/.test(value) || /[\\\r\n]/.test(value)) return null;
  const base = 'https://canvas-auth.invalid';
  const url = new URL(value, base);
  if (url.origin !== base || /^\/auth(?:\/|$)/i.test(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function useAuthEntry() {
  const { state, search } = useLocation();
  const setRedirectPath = useAuthStore(store => store.setRedirectPath);

  useEffect(() => {
    if (state?.guestAction === 'meeting' && state.from?.pathname === '/canvas/guest') {
      try { sessionStorage.setItem(GUEST_MEETING_INTENT_KEY, '1'); } catch { /* the draft can still be claimed */ }
      return;
    }
    const from = typeof state?.from?.pathname === 'string'
      ? `${state.from.pathname}${state.from.search ?? ''}${state.from.hash ?? ''}`
      : null;
    const path = safeAuthReturnPath(new URLSearchParams(search).get('redirect')) ?? safeAuthReturnPath(from);
    if (path && path !== '/canvas/guest') setRedirectPath(path);
  }, [state, search, setRedirectPath]);

  const { data, isError, isFetching, isPending, refetch } = useQuery({
    queryKey: ['auth', 'capabilities'],
    queryFn: ({ signal }) => getAuthCapabilities(signal),
    retry: false,
    staleTime: 30000,
  });
  // Older capability responses did not have a separate email sign-in switch.
  const hasCapabilities = !isError && typeof data?.googleEnabled === 'boolean' &&
    typeof data.emailSignupEnabled === 'boolean' &&
    (data.emailLoginEnabled === undefined || typeof data.emailLoginEnabled === 'boolean');
  return {
    googleEnabled: hasCapabilities && import.meta.env.VITE_CANVAS_GOOGLE_OAUTH_ENABLED !== 'false' && data.googleEnabled,
    emailLoginEnabled: hasCapabilities && data.emailLoginEnabled !== false,
    emailSignupEnabled: hasCapabilities && data.emailSignupEnabled,
    isPending: isPending || (!hasCapabilities && isFetching),
    optionsUnavailable: !hasCapabilities,
    retryOptions: refetch,
  };
}
