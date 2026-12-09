import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';

// authStore imports from these paths directly — mock them, not the barrel
vi.mock('@/lib/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  refreshToken: vi.fn(),
  getOAuthUrl: vi.fn(),
  handleOAuthCallback: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));

vi.mock('@/lib/api/client', () => {
  class MockApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }
  return {
    clearTokens: vi.fn(),
    getAccessToken: vi.fn(),
    setAccessToken: vi.fn(),
    setRefreshToken: vi.fn(),
    getRefreshToken: vi.fn(),
    ApiError: MockApiError,
    apiRequest: vi.fn(),
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  };
});

vi.mock('@/lib/api/health', () => ({
  checkBackendHealth: vi.fn().mockResolvedValue(true),
}));

// authStore calls useSettingsStore.getState().loadFromServer() after login/register/checkAuth
vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: {
    getState: vi.fn().mockReturnValue({
      loadFromServer: vi.fn().mockResolvedValue(undefined),
    }),
  },
}));

// analytics calls are fire-and-forget — mock to prevent side effects
vi.mock('@/lib/analytics', () => ({
  trackSignUp: vi.fn(),
  trackLogin: vi.fn(),
}));

// queryClient.clear() is called on logout
vi.mock('@/lib/queryClient', () => ({
  queryClient: { clear: vi.fn() },
}));

import { useAuthStore } from '@/store/authStore';
import * as authApiModule from '@/lib/api/auth';
import { clearTokens, getAccessToken } from '@/lib/api/client';
import { checkBackendHealth } from '@/lib/api/health';

// Typed aliases for cleaner vi.mocked() calls
const authApi = authApiModule;

/**
 * Auth Store Unit Tests
 *
 * These tests verify the authentication state management including:
 * - Login action
 * - Logout action
 * - Registration
 * - Check auth
 * - Error handling
 */
describe('AuthStore', () => {
  // Mock user data
  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
    name: 'Test User',
    createdAt: '2024-01-01T00:00:00Z',
  };

  const mockAuthResponse = {
    user: mockUser,
    tokens: {
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
      expiresIn: 900,
    },
  };

  beforeEach(async () => {
    // Reset store to initial state
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      isInitialized: false,
      backendUnavailable: false,
      error: null,
      redirectPath: null,
    });

    // clearAllMocks preserves implementations; resetAllMocks (afterEach) clears them,
    // so we need to re-establish the implementations that the store depends on.
    vi.clearAllMocks();
    vi.mocked(checkBackendHealth).mockResolvedValue(true);

    // Re-setup settingsStore mock: afterEach.vi.resetAllMocks() clears the getState
    // return value, which causes TypeError inside catch blocks and overwrites auth state.
    const { useSettingsStore } = await import('@/store/settingsStore');
    vi.mocked(useSettingsStore.getState).mockReturnValue({
      loadFromServer: vi.fn().mockResolvedValue(undefined),
    } as ReturnType<typeof useSettingsStore.getState>);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = useAuthStore.getState();

      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.isInitialized).toBe(false);
      expect(state.backendUnavailable).toBe(false);
      expect(state.error).toBeNull();
      expect(state.redirectPath).toBeNull();
    });
  });

  describe('login', () => {
    describe('successful login', () => {
      it('should set user and authentication state on successful login', async () => {
        vi.mocked(authApi.login).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore.getState().login('test@example.com', 'password123');
        });

        const state = useAuthStore.getState();

        expect(state.user).toEqual(mockUser);
        expect(state.isAuthenticated).toBe(true);
        expect(state.isLoading).toBe(false);
        expect(state.error).toBeNull();
      });

      it('should call authApi.login with correct credentials', async () => {
        vi.mocked(authApi.login).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore.getState().login('test@example.com', 'password123');
        });

        expect(authApi.login).toHaveBeenCalledWith({
          email: 'test@example.com',
          password: 'password123',
        });
        expect(authApi.login).toHaveBeenCalledTimes(1);
      });

      it('should set isLoading to true during login', async () => {
        vi.mocked(authApi.login).mockImplementation(() => {
          // Check state while "loading"
          expect(useAuthStore.getState().isLoading).toBe(true);
          return Promise.resolve(mockAuthResponse);
        });

        await act(async () => {
          await useAuthStore.getState().login('test@example.com', 'password123');
        });

        expect(useAuthStore.getState().isLoading).toBe(false);
      });

      it('should clear any previous errors on login attempt', async () => {
        // Set an initial error
        useAuthStore.setState({ error: 'Previous error' });

        vi.mocked(authApi.login).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore.getState().login('test@example.com', 'password123');
        });

        expect(useAuthStore.getState().error).toBeNull();
      });
    });

    describe('failed login', () => {
      it('should set error message on login failure', async () => {
        const error = new Error('Invalid credentials');
        vi.mocked(authApi.login).mockRejectedValue(error);

        let caughtError: unknown;
        await act(async () => {
          try {
            await useAuthStore.getState().login('test@example.com', 'wrongpassword');
          } catch (e) {
            caughtError = e;
          }
        });

        expect(caughtError).toBeInstanceOf(Error);
        const state = useAuthStore.getState();

        expect(state.user).toBeNull();
        expect(state.isAuthenticated).toBe(false);
        expect(state.isLoading).toBe(false);
        expect(state.error).toBe('Invalid credentials');
      });

      it('should set generic error message for non-Error exceptions', async () => {
        vi.mocked(authApi.login).mockRejectedValue('string error');

        let caughtError: unknown;
        await act(async () => {
          try {
            await useAuthStore.getState().login('test@example.com', 'password');
          } catch (e) {
            caughtError = e;
          }
        });

        expect(caughtError).toBeDefined();
        expect(useAuthStore.getState().error).toBe('Login failed');
      });

      it('should throw the error after setting state', async () => {
        const error = new Error('Network error');
        vi.mocked(authApi.login).mockRejectedValue(error);

        await expect(
          act(async () => {
            await useAuthStore.getState().login('test@example.com', 'password');
          }),
        ).rejects.toThrow('Network error');
      });
    });
  });

  describe('register', () => {
    describe('successful registration', () => {
      it('should set user and authentication state on successful registration', async () => {
        vi.mocked(authApi.register).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore
            .getState()
            .register('new@example.com', 'Password123!', 'New User');
        });

        const state = useAuthStore.getState();

        expect(state.user).toEqual(mockUser);
        expect(state.isAuthenticated).toBe(true);
        expect(state.isLoading).toBe(false);
        expect(state.error).toBeNull();
      });

      it('should call authApi.register with correct data', async () => {
        vi.mocked(authApi.register).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore
            .getState()
            .register('new@example.com', 'Password123!', 'New User');
        });

        expect(authApi.register).toHaveBeenCalledWith({
          email: 'new@example.com',
          password: 'Password123!',
          name: 'New User',
        });
      });
    });

    describe('failed registration', () => {
      it('should set error message on registration failure', async () => {
        const error = new Error('Email already exists');
        vi.mocked(authApi.register).mockRejectedValue(error);

        let caughtError: unknown;
        await act(async () => {
          try {
            await useAuthStore
              .getState()
              .register('existing@example.com', 'Password123!', 'User');
          } catch (e) {
            caughtError = e;
          }
        });

        expect(caughtError).toBeInstanceOf(Error);
        expect(useAuthStore.getState().error).toBe('Email already exists');
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
      });
    });
  });

  describe('logout', () => {
    beforeEach(() => {
      // Set up authenticated state
      useAuthStore.setState({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      });
    });

    it('should clear user and authentication state on logout', async () => {
      vi.mocked(authApi.logout).mockResolvedValue(undefined);

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();

      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.error).toBeNull();
    });

    it('should call authApi.logout', async () => {
      vi.mocked(authApi.logout).mockResolvedValue(undefined);

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      expect(authApi.logout).toHaveBeenCalledTimes(1);
    });

    it('should call clearTokens after logout', async () => {
      vi.mocked(authApi.logout).mockResolvedValue(undefined);

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      expect(clearTokens).toHaveBeenCalledTimes(1);
    });

    it('should clear state even if API call fails', async () => {
      vi.mocked(authApi.logout).mockRejectedValue(new Error('Network error'));

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      const state = useAuthStore.getState();

      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(clearTokens).toHaveBeenCalledTimes(1);
    });

    it('should clear redirect path on logout', async () => {
      useAuthStore.setState({ redirectPath: '/dashboard' });
      vi.mocked(authApi.logout).mockResolvedValue(undefined);

      await act(async () => {
        await useAuthStore.getState().logout();
      });

      expect(useAuthStore.getState().redirectPath).toBeNull();
    });
  });

  describe('checkAuth', () => {
    describe('with valid token', () => {
      it('should fetch and set user data when token exists', async () => {
        vi.mocked(getAccessToken).mockReturnValue('valid-token');
        vi.mocked(authApi.getMe).mockResolvedValue(mockUser);

        await act(async () => {
          await useAuthStore.getState().checkAuth();
        });

        const state = useAuthStore.getState();

        expect(state.user).toEqual(mockUser);
        expect(state.isAuthenticated).toBe(true);
        expect(state.isInitialized).toBe(true);
        expect(state.isLoading).toBe(false);
      });

      it('should set isLoading during check', async () => {
        vi.mocked(getAccessToken).mockReturnValue('valid-token');
        vi.mocked(authApi.getMe).mockImplementation(() => {
          expect(useAuthStore.getState().isLoading).toBe(true);
          return Promise.resolve(mockUser);
        });

        await act(async () => {
          await useAuthStore.getState().checkAuth();
        });
      });
    });

    describe('without token', () => {
      it('should set isInitialized without making API call when no token', async () => {
        vi.mocked(getAccessToken).mockReturnValue(null);

        await act(async () => {
          await useAuthStore.getState().checkAuth();
        });

        expect(authApi.getMe).not.toHaveBeenCalled();
        expect(useAuthStore.getState().isInitialized).toBe(true);
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
      });
    });

    describe('when backend health check fails', () => {
      it('should set backendUnavailable and not call getMe', async () => {
        vi.mocked(getAccessToken).mockReturnValue('valid-token');
        vi.mocked(checkBackendHealth).mockResolvedValue(false);

        await act(async () => {
          await useAuthStore.getState().checkAuth();
        });

        expect(checkBackendHealth).toHaveBeenCalled();
        expect(authApi.getMe).not.toHaveBeenCalled();
        const state = useAuthStore.getState();
        expect(state.backendUnavailable).toBe(true);
        expect(state.isInitialized).toBe(true);
        expect(state.isAuthenticated).toBe(false);
      });
    });

    describe('with invalid token', () => {
      it('should clear auth state and tokens when token is invalid (401)', async () => {
        const { ApiError } = await import('@/lib/api/client');
        vi.mocked(getAccessToken).mockReturnValue('invalid-token');
        vi.mocked(authApi.getMe).mockRejectedValue(new ApiError('Unauthorized', 401));

        await act(async () => {
          await useAuthStore.getState().checkAuth();
        });

        const state = useAuthStore.getState();

        expect(state.user).toBeNull();
        expect(state.isAuthenticated).toBe(false);
        expect(state.isInitialized).toBe(true);
        expect(state.backendUnavailable).toBe(false);
        expect(clearTokens).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('initialize', () => {
    it('should call checkAuth if not initialized', async () => {
      vi.mocked(getAccessToken).mockReturnValue('token');
      vi.mocked(authApi.getMe).mockResolvedValue(mockUser);

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      expect(authApi.getMe).toHaveBeenCalled();
      expect(useAuthStore.getState().isInitialized).toBe(true);
    });

    it('should not call checkAuth if already initialized', async () => {
      useAuthStore.setState({ isInitialized: true });

      await act(async () => {
        await useAuthStore.getState().initialize();
      });

      expect(authApi.getMe).not.toHaveBeenCalled();
    });
  });

  describe('setUser', () => {
    it('should set user and isAuthenticated to true when user provided', () => {
      act(() => {
        useAuthStore.getState().setUser(mockUser);
      });

      expect(useAuthStore.getState().user).toEqual(mockUser);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });

    it('should set user to null and isAuthenticated to false when null provided', () => {
      useAuthStore.setState({ user: mockUser, isAuthenticated: true });

      act(() => {
        useAuthStore.getState().setUser(null);
      });

      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  });

  describe('setError', () => {
    it('should set error message', () => {
      act(() => {
        useAuthStore.getState().setError('Test error');
      });

      expect(useAuthStore.getState().error).toBe('Test error');
    });

    it('should clear error when null provided', () => {
      useAuthStore.setState({ error: 'Existing error' });

      act(() => {
        useAuthStore.getState().setError(null);
      });

      expect(useAuthStore.getState().error).toBeNull();
    });
  });

  describe('clearError', () => {
    it('should clear error message', () => {
      useAuthStore.setState({ error: 'Test error' });

      act(() => {
        useAuthStore.getState().clearError();
      });

      expect(useAuthStore.getState().error).toBeNull();
    });
  });

  describe('setRedirectPath', () => {
    it('should set redirect path', () => {
      act(() => {
        useAuthStore.getState().setRedirectPath('/dashboard');
      });

      expect(useAuthStore.getState().redirectPath).toBe('/dashboard');
    });

    it('should clear redirect path when null provided', () => {
      useAuthStore.setState({ redirectPath: '/dashboard' });

      act(() => {
        useAuthStore.getState().setRedirectPath(null);
      });

      expect(useAuthStore.getState().redirectPath).toBeNull();
    });
  });

  describe('reset', () => {
    it('should reset store to initial state and clear tokens', () => {
      useAuthStore.setState({
        user: mockUser,
        isAuthenticated: true,
        isLoading: true,
        isInitialized: true,
        error: 'Some error',
        redirectPath: '/dashboard',
      });

      act(() => {
        useAuthStore.getState().reset();
      });

      const state = useAuthStore.getState();

      expect(state.user).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.isInitialized).toBe(false);
      expect(state.error).toBeNull();
      expect(state.redirectPath).toBeNull();
      expect(clearTokens).toHaveBeenCalledTimes(1);
    });
  });

  describe('OAuth Actions', () => {
    describe('loginWithGoogle', () => {
      it('should redirect to Google OAuth URL', () => {
        const mockUrl = 'https://accounts.google.com/oauth';
        vi.mocked(authApi.getOAuthUrl).mockReturnValue(mockUrl);

        // Mock window.location
        const originalLocation = window.location;
        const mockLocation = { href: '' };
        delete (window as { location?: Location }).location;
        Object.defineProperty(window, 'location', {
          value: mockLocation,
          writable: true,
          configurable: true,
        });

        useAuthStore.getState().loginWithGoogle();

        expect(authApi.getOAuthUrl).toHaveBeenCalledWith('google');
        expect(window.location.href).toBe(mockUrl);

        window.location = originalLocation;
      });
    });

    describe('loginWithGithub', () => {
      it('should redirect to GitHub OAuth URL', () => {
        const mockUrl = 'https://github.com/login/oauth';
        vi.mocked(authApi.getOAuthUrl).mockReturnValue(mockUrl);

        const originalLocation = window.location;
        const mockLocation = { href: '' };
        delete (window as { location?: Location }).location;
        Object.defineProperty(window, 'location', {
          value: mockLocation,
          writable: true,
          configurable: true,
        });

        useAuthStore.getState().loginWithGithub();

        expect(authApi.getOAuthUrl).toHaveBeenCalledWith('github');
        expect(window.location.href).toBe(mockUrl);

        window.location = originalLocation;
      });
    });

    describe('handleOAuthCallback', () => {
      it('should handle OAuth callback and set auth state', async () => {
        vi.mocked(authApi.handleOAuthCallback).mockResolvedValue(mockAuthResponse);

        await act(async () => {
          await useAuthStore
            .getState()
            .handleOAuthCallback('google', 'auth-code', 'state');
        });

        expect(authApi.handleOAuthCallback).toHaveBeenCalledWith(
          'google',
          'auth-code',
          'state',
        );

        const state = useAuthStore.getState();
        expect(state.user).toEqual(mockUser);
        expect(state.isAuthenticated).toBe(true);
      });

      it('should set error on OAuth callback failure', async () => {
        vi.mocked(authApi.handleOAuthCallback).mockRejectedValue(
          new Error('OAuth failed'),
        );

        let caughtError: unknown;
        await act(async () => {
          try {
            await useAuthStore
              .getState()
              .handleOAuthCallback('google', 'invalid-code', 'state');
          } catch (e) {
            caughtError = e;
          }
        });

        expect(caughtError).toBeInstanceOf(Error);
        expect(useAuthStore.getState().error).toBe('OAuth failed');
        expect(useAuthStore.getState().isAuthenticated).toBe(false);
      });
    });
  });

  describe('Selector Hooks', () => {
    it('useUser should return user from state', () => {
      useAuthStore.setState({ user: mockUser });
      // Note: This would need to be tested in a component context
    });
  });
});
