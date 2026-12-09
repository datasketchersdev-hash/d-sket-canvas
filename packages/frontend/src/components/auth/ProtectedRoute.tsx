import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { PageLoader } from '@/components/common/Loaders';
import { loggers } from '@/lib/logger';

interface ProtectedRouteProps {
  /**
   * Children to render when authenticated
   */
  children: React.ReactNode;
  /**
   * Redirect path when not authenticated
   */
  redirectTo?: string;
}

/**
 * Protected route component that requires authentication
 *
 * @example
 * ```tsx
 * <ProtectedRoute>
 *   <Dashboard />
 * </ProtectedRoute>
 *
 * <ProtectedRoute redirectTo="/login">
 *   <Settings />
 * </ProtectedRoute>
 * ```
 */
export function ProtectedRoute({
  children,
  redirectTo = '/auth/login',
}: ProtectedRouteProps) {
  const location = useLocation();
  const { isAuthenticated, isInitialized, isLoading, initialize, setRedirectPath } =
    useAuthVM();

  // Initialize auth on mount
  useEffect(() => {
    loggers.auth.info('ProtectedRoute initialize requested', {
      path: location.pathname,
    });
    initialize();
  }, [initialize, location.pathname]);

  useEffect(() => {
    loggers.auth.info('ProtectedRoute state changed', {
      path: location.pathname,
      isInitialized,
      isAuthenticated,
      isLoading,
    });
  }, [location.pathname, isInitialized, isAuthenticated, isLoading]);

  // Store the current path for redirect after login
  // #407: auth 페이지 자체를 redirectPath로 저장하지 않도록 순환 참조 방지
  useEffect(() => {
    if (isInitialized && !isAuthenticated) {
      const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/callback'];
      const isAuthPage = AUTH_PATHS.some((p) => location.pathname.startsWith(p));
      if (!isAuthPage) {
        setRedirectPath(location.pathname + location.search);
      }
    }
  }, [isInitialized, isAuthenticated, location, setRedirectPath]);

  // Show loading while checking auth
  if (!isInitialized || isLoading) {
    return <PageLoader message="Checking authentication..." />;
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  // Render children if authenticated
  return <>{children}</>;
}

export default ProtectedRoute;
