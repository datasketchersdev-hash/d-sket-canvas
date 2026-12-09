/**
 * Authentication Store
 * Manages user authentication state with Zustand
 */

import { create } from 'zustand';
import { devtools, persist, createJSONStorage } from 'zustand/middleware';

import type { User, OAuthProvider } from '@/types';
import { queryClient } from '@/lib/queryClient';
import { trackSignUp, trackLogin } from '@/lib/analytics';
// PERF-001: 직접 파일 경로 import — 배럴 인덱스 경유 시 불필요한 API 모듈 포함 방지
import * as authApi from '@/lib/api/auth';
import { clearTokens, getAccessToken, ApiError } from '@/lib/api/client';
import { checkBackendHealth } from '@/lib/api/health';
import { useSettingsStore } from './settingsStore';
// #734: canvasStore는 authStore를 import하지 않으므로 직접 import 안전
import { useCanvasStore } from './canvasStore';
// #734: collaborationStore는 authStore를 import하므로 순환 의존 방지를 위해 동적 import 사용

/**
 * Auth store state
 */
interface AuthState {
  // User data
  user: User | null;

  // Auth status
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;

  // Backend unreachable (network/5xx/timeout); token kept for retry
  backendUnavailable: boolean;

  // Error state
  error: string | null;

  // Redirect after login
  redirectPath: string | null;

  // #341: Guard flag to prevent concurrent initialize() calls
  _isInitializing: boolean;
}

/**
 * Auth store actions
 */
interface AuthActions {
  // Auth operations
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  loginWithGoogle: () => void;
  loginWithGithub: () => void;
  handleOAuthCallback: (
    provider: OAuthProvider,
    code: string,
    state: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<void>;

  // Session management
  checkAuth: () => Promise<void>;
  initialize: () => Promise<void>;

  // State management
  setUser: (user: User | null) => void;
  setError: (error: string | null) => void;
  setRedirectPath: (path: string | null) => void;
  clearError: () => void;
  clearBackendUnavailable: () => void;
  reset: () => void;
}

/**
 * Timeout for checkAuth / getMe (ms). Prevents indefinite "Checking authentication..." when backend is slow or unreachable.
 */
const CHECK_AUTH_TIMEOUT_MS = 10000;

/**
 * Wrap a promise with a timeout. Rejects with message after ms.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(message)), ms)
    ),
  ]);
}

/**
 * Initial state
 */
const initialState: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  isInitialized: false,
  backendUnavailable: false,
  error: null,
  redirectPath: null,
  _isInitializing: false,
};

/**
 * Auth store
 */
export const useAuthStore = create<AuthState & AuthActions>()(
  devtools(
    persist(
      (set, get) => ({
        ...initialState,

        /**
         * Login with email and password
         */
        login: async (email: string, password: string) => {
          set({ isLoading: true, error: null }, false, 'login/pending');

          try {
            const response = await authApi.login({ email, password });
            set(
              {
                user: response.user,
                isAuthenticated: true,
                isLoading: false,
                error: null,
              },
              false,
              'login/fulfilled'
            );
            trackLogin('email');
            useSettingsStore.getState().loadFromServer();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'Login failed';
            set(
              { isLoading: false, error: message, isAuthenticated: false },
              false,
              'login/rejected'
            );
            throw error;
          }
        },

        /**
         * Register a new user
         */
        register: async (email: string, password: string, name: string) => {
          set({ isLoading: true, error: null }, false, 'register/pending');

          try {
            const response = await authApi.register({ email, password, name });
            set(
              {
                user: response.user,
                isAuthenticated: true,
                isLoading: false,
                error: null,
              },
              false,
              'register/fulfilled'
            );
            trackSignUp('email');
            useSettingsStore.getState().loadFromServer();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'Registration failed';
            set(
              { isLoading: false, error: message, isAuthenticated: false },
              false,
              'register/rejected'
            );
            throw error;
          }
        },

        /**
         * Initiate Google OAuth login
         */
        loginWithGoogle: () => {
          const url = authApi.getOAuthUrl('google');
          window.location.href = url;
        },

        /**
         * Initiate GitHub OAuth login
         */
        loginWithGithub: () => {
          const url = authApi.getOAuthUrl('github');
          window.location.href = url;
        },

        /**
         * Handle OAuth callback
         */
        handleOAuthCallback: async (
          provider: OAuthProvider,
          code: string,
          state: string
        ) => {
          set({ isLoading: true, error: null }, false, 'oauthCallback/pending');

          try {
            const response = await authApi.handleOAuthCallback(
              provider,
              code,
              state
            );
            set(
              {
                user: response.user,
                isAuthenticated: true,
                isLoading: false,
                isInitialized: true,
                error: null,
              },
              false,
              'oauthCallback/fulfilled'
            );
            trackLogin(provider as 'google' | 'github');
            useSettingsStore.getState().loadFromServer();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'OAuth login failed';
            set(
              { isLoading: false, error: message, isAuthenticated: false },
              false,
              'oauthCallback/rejected'
            );
            throw error;
          }
        },

        /**
         * Logout current user
         */
        logout: async () => {
          set({ isLoading: true }, false, 'logout/pending');

          try {
            await authApi.logout();
          } catch {
            // Ignore logout errors
          } finally {
            clearTokens();
            queryClient.clear();

            // #734: 이전 세션 데이터 잔존 방지 — 관련 스토어 초기화
            useCanvasStore.setState({
              nodes: [], edges: [], canvasId: null, isDirty: false,
            });
            // collaborationStore는 authStore를 참조하므로 동적 import로 순환 의존 방지
            void import('./collaborationStore').then(({ useCollaborationStore }) => {
              useCollaborationStore.getState().reset();
            });

            set(
              {
                user: null,
                isAuthenticated: false,
                isLoading: false,
                error: null,
                redirectPath: null,
              },
              false,
              'logout/fulfilled'
            );
          }
        },

        /**
         * Refresh access token
         */
        refreshToken: async () => {
          try {
            await authApi.refreshToken();
          } catch (error) {
            // If refresh fails, logout
            get().logout();
            throw error;
          }
        },

        /**
         * Check if user is authenticated
         */
        checkAuth: async () => {
          const token = getAccessToken();

          if (!token) {
            set(
              { isAuthenticated: false, user: null, isInitialized: true },
              false,
              'checkAuth/noToken'
            );
            return;
          }

          set({ isLoading: true, backendUnavailable: false }, false, 'checkAuth/pending');

          try {
            const healthy = await checkBackendHealth();
            if (!healthy) {
              set(
                {
                  user: null,
                  isAuthenticated: false,
                  isLoading: false,
                  isInitialized: true,
                  backendUnavailable: true,
                },
                false,
                'checkAuth/backendUnavailable'
              );
              return;
            }

            const user = await withTimeout(
              authApi.getMe(),
              CHECK_AUTH_TIMEOUT_MS,
              'Auth check timeout'
            );
            set(
              {
                user,
                isAuthenticated: true,
                isLoading: false,
                isInitialized: true,
                backendUnavailable: false,
              },
              false,
              'checkAuth/fulfilled'
            );
            useSettingsStore.getState().loadFromServer();
          } catch (err) {
            const isUnauthorized =
              err instanceof ApiError && err.status === 401;
            if (isUnauthorized) {
              clearTokens();
            }
            set(
              {
                user: null,
                isAuthenticated: false,
                isLoading: false,
                isInitialized: true,
                backendUnavailable: !isUnauthorized,
              },
              false,
              'checkAuth/rejected'
            );
          }
        },

        /**
         * Initialize auth state on app load
         * #341: Use dedicated _isInitializing flag to prevent concurrent initialize() calls.
         * isLoading alone is insufficient as it is shared with login/register operations.
         */
        initialize: async () => {
          const { isInitialized, _isInitializing } = get();
          // Prevent multiple concurrent initializations
          if (isInitialized || _isInitializing) return;

          set({ _isInitializing: true }, false, 'initialize/start');
          try {
            await get().checkAuth();
          } finally {
            set({ _isInitializing: false }, false, 'initialize/end');
          }
        },

        /**
         * Set user data
         */
        setUser: (user: User | null) => {
          set(
            { user, isAuthenticated: !!user },
            false,
            'setUser'
          );
        },

        /**
         * Set error message
         */
        setError: (error: string | null) => {
          set({ error }, false, 'setError');
        },

        /**
         * Set redirect path after login
         */
        setRedirectPath: (path: string | null) => {
          set({ redirectPath: path }, false, 'setRedirectPath');
        },

        /**
         * Clear error
         */
        clearError: () => {
          set({ error: null }, false, 'clearError');
        },

        /**
         * Clear backend unavailable flag (e.g. before retry)
         */
        clearBackendUnavailable: () => {
          set({ backendUnavailable: false }, false, 'clearBackendUnavailable');
        },

        /**
         * Reset store to initial state
         */
        reset: () => {
          clearTokens();
          set(initialState, false, 'reset');
        },
      }),
      {
        name: 'auth-storage',
        storage: createJSONStorage(() => sessionStorage),
        partialize: (state) => ({
          redirectPath: state.redirectPath,
        }),
      }
    ),
    { name: 'auth-store' }
  )
);

/**
 * Selector hooks for optimized re-renders
 */
export const useUser = () => useAuthStore((state) => state.user);
export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);
export const useAuthLoading = () => useAuthStore((state) => state.isLoading);
export const useAuthError = () => useAuthStore((state) => state.error);
export const useAuthInitialized = () => useAuthStore((state) => state.isInitialized);
export const useBackendUnavailable = () => useAuthStore((state) => state.backendUnavailable);
