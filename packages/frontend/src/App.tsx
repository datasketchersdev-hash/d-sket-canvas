import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Suspense, lazy, useEffect, useRef } from 'react';

// PERF-001: 직접 파일 경로 import
// @components/auth 인덱스 경유 시 LoginForm/RegisterForm(zod, react-hook-form side-effect) 포함 방지
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageLoader } from '@components/common/Loaders';
// #106/#107: 페이지별 스켈레톤 + 오프라인 배너
// PERF-001 준수 — 직접 파일 경로 import
import {
  HomeSkeleton,
  EditorSkeleton,
  AuthSkeleton,
  SettingsSkeleton,
  GenericPageSkeleton,
} from '@components/common/PageSkeletons';
import { OfflineBanner } from '@components/common/OfflineBanner';
import { ClaimCanvasModal } from '@/components/guest/ClaimCanvasModal';
// PERF-001: 직접 파일 경로 import — @/store 인덱스 경유 시 canvasStore(→@xyflow/react) 포함 방지
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
// PERF-001: 직접 파일 경로 import — tree-shaking 보장
import { useDNSPrefetch, usePreconnect } from '@/hooks/usePrefetch';
import { useSupportWidget } from '@/hooks/useSupportWidget';
import { ErrorBoundary } from '@d-sket/design-system';
import { ToastContainer } from '@components/shared/Toast';
import { AnalyticsConsent } from '@/components/common/AnalyticsConsent';
import { reportReactError } from '@/lib/sentry';
import { loggers } from '@/lib/logger';

// ── Lazy-loaded chunks ─────────────────────────────────────────────────────────
// PERF-001: Layout → lazy load
// 이유: 인증된 사용자 전용 — 미인증 Landing 페이지에서 Layout과 그 의존성 체인
//       (permissionStore, UserMenu, NotificationBell 등)이 초기 번들에 포함되면
//       불필요한 JS 파싱이 발생하고 @xyflow/react가 초기 preload에 끌려옴
const Layout = lazy(() => import(/* webpackChunkName: "layout" */ '@components/layout/Layout'));

// Pages
const Landing = lazy(() => import(/* webpackChunkName: "landing" */ '@pages/Landing'));
const Home = lazy(() => import(/* webpackChunkName: "home" */ '@pages/Home'));
const Editor = lazy(() => import(/* webpackChunkName: "editor" */ '@pages/Editor'));
const Login = lazy(() => import(/* webpackChunkName: "auth" */ '@pages/Login'));
const Register = lazy(() => import(/* webpackChunkName: "auth" */ '@pages/Register'));
const LegalDocument = lazy(() => import('@pages/LegalDocument'));
const OAuthCallback = lazy(() => import(/* webpackChunkName: "auth" */ '@pages/OAuthCallback'));
const InvitationAccept = lazy(() => import(/* webpackChunkName: "invitation" */ '@pages/InvitationAccept'));

// Settings, Help, Billing pages
const Settings = lazy(() => import(/* webpackChunkName: "settings" */ '@pages/Settings'));
const Billing = lazy(() => import(/* webpackChunkName: "billing" */ '@pages/Billing'));
const Help = lazy(() => import(/* webpackChunkName: "help" */ '@pages/Help'));
const NotFound = lazy(() => import(/* webpackChunkName: "not-found" */ '@pages/NotFound'));
// BUG-SHARE-VIEWER-001: 공유 링크 뷰어 (Public — 비로그인 접근 가능)
const SharedCanvasViewer = lazy(() => import(/* webpackChunkName: "share-viewer" */ '@pages/SharedCanvasViewer'));
// #912: 임베드 뷰어 (Public — iframe 읽기전용, UI 크롬 없음)
const EmbedViewer = lazy(() => import(/* webpackChunkName: "embed-viewer" */ '@pages/EmbedViewer'));

/**
 * RootRoute: / 진입 시 인증 여부에 따라 분기
 * - 미인증 + "/" → Landing 렌더 (URL 변경 없음)
 * - 미인증 + "/settings" 등 하위 경로 → /auth/login 리다이렉트
 * - 인증됨 → Layout 렌더 (기존 동작 그대로)
 */
function RootRoute() {
  const { isAuthenticated, isInitialized } = useAuthStore();
  const location = useLocation();

  if (!isInitialized) return <PageLoader />;

  if (!isAuthenticated) {
    // 루트 경로면 Landing 표시
    if (location.pathname === '/') return <Landing />;
    // 그 외 경로는 로그인으로 리다이렉트 (기존 ProtectedRoute 동작)
    return <Navigate to="/auth/login" state={{ from: location }} replace />;
  }

  return <Layout />;
}

function App() {
  const { initialize, login, isAuthenticated, isInitialized, user } = useAuthStore();
  const autoLoginAttempted = useRef(false);
  const location = useLocation();

  // Access settings store to trigger rehydration and theme application
  // The store's onRehydrateStorage callback will apply the saved theme
  useSettingsStore();

  // #909: Tawk.to 고객지원 위젯 — support config API 연동 + 동적 스크립트 삽입
  useSupportWidget();

  // DNS prefetch for external resources
  useDNSPrefetch([
    'https://fonts.googleapis.com',
    'https://fonts.gstatic.com',
  ]);

  // Preconnect to API server
  usePreconnect([
    { url: import.meta.env.VITE_API_URL || 'http://localhost:4000', crossOrigin: 'anonymous' },
  ]);

  // Initialize auth state on app load
  useEffect(() => {
    loggers.auth.info('Auth initialization requested', {
      path: location.pathname,
    });
    initialize();
  }, [initialize, location.pathname]);

  useEffect(() => {
    loggers.auth.info('Auth state changed', {
      path: location.pathname,
      isInitialized,
      isAuthenticated,
      hasUser: Boolean(user),
    });
  }, [location.pathname, isInitialized, isAuthenticated, user]);

  // Development auto-login
  useEffect(() => {
    const shouldAutoLogin =
      import.meta.env.DEV &&
      import.meta.env.VITE_DEV_AUTO_LOGIN === 'true' &&
      isInitialized &&
      !isAuthenticated &&
      !autoLoginAttempted.current;

    if (shouldAutoLogin) {
      autoLoginAttempted.current = true;
      const email = import.meta.env.VITE_DEV_USER_EMAIL;
      const password = import.meta.env.VITE_DEV_USER_PASSWORD;

      if (email && password) {
        loggers.auth.info('[Dev] Auto-login with:', email);
        login(email, password).catch((err) => {
          loggers.auth.warn('[Dev] Auto-login failed:', err.message);
        });
      }
    }
  }, [isInitialized, isAuthenticated, login]);

  return (
    <ErrorBoundary onError={reportReactError}>
      {/* #106: 오프라인 배너 — 전체 앱 최상단 고정 */}
      <OfflineBanner />

      {/* #107: 최외곽 Suspense는 폴백 중 하나 (실제 fallback은 각 Route에서 지정) */}
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Auth Routes (Public) — #107: AuthSkeleton fallback + page-enter transition */}
          <Route
            path="/auth/login"
            element={
              <div className="page-enter">
                <Suspense fallback={<AuthSkeleton />}>
                  <Login />
                </Suspense>
              </div>
            }
          />
          <Route
            path="/auth/register"
            element={
              <div className="page-enter">
                <Suspense fallback={<AuthSkeleton />}>
                  <Register />
                </Suspense>
              </div>
            }
          />
          <Route path="/auth/callback/:provider" element={<OAuthCallback />} />
          <Route path="/terms" element={<LegalDocument kind="terms" />} />
          <Route path="/privacy" element={<LegalDocument kind="privacy" />} />

          {/* Root: 미인증 → Landing, 인증됨 → Layout (Home 등) */}
          <Route path="/" element={<RootRoute />}>
            {/* #107: Home은 HomeSkeleton으로 + page-enter transition */}
            <Route
              index
              element={
                <div className="page-enter">
                  <ErrorBoundary showHomeLink={false} onError={reportReactError}>
                    <Suspense fallback={<HomeSkeleton />}>
                      <Home />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              }
            />
            <Route
              path="settings"
              element={
                <div className="page-enter">
                  <ErrorBoundary onError={reportReactError}>
                    <Suspense fallback={<SettingsSkeleton />}>
                      <Settings />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              }
            />
            {/* #114: /profile → /settings 리다이렉트 */}
            <Route path="profile" element={<Navigate to="/settings" replace />} />
            {/* #162: 결제 독립 페이지 */}
            <Route
              path="billing"
              element={
                <div className="page-enter">
                  <ErrorBoundary onError={reportReactError}>
                    <Suspense fallback={<SettingsSkeleton />}>
                      <Billing />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              }
            />
            <Route
              path="help"
              element={
                <div className="page-enter">
                  <ErrorBoundary onError={reportReactError}>
                    <Suspense fallback={<GenericPageSkeleton />}>
                      <Help />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              }
            />
          </Route>

          {/* Guest Editor Route (Public, browser-local limited mode) */}
          <Route
            path="/canvas/guest"
            element={
              <Suspense fallback={<EditorSkeleton />}>
                <Editor />
              </Suspense>
            }
          />

          {/* Editor Route (Full screen, no layout, Protected) — EditorSkeleton에 자체 애니메이션 있음 */}
          <Route
            path="/canvas/:canvasId"
            element={
              <ProtectedRoute>
                <Suspense fallback={<EditorSkeleton />}>
                  <Editor />
                </Suspense>
              </ProtectedRoute>
            }
          />

          {/* Share Viewer Route (Public — 비로그인 접근 가능) */}
          {/* BUG-SHARE-VIEWER-001: ProtectedRoute 제외 */}
          <Route
            path="/share/:token"
            element={
              <div className="page-enter">
                <ErrorBoundary onError={reportReactError}>
                  <Suspense fallback={<GenericPageSkeleton />}>
                    <SharedCanvasViewer />
                  </Suspense>
                </ErrorBoundary>
              </div>
            }
          />

          {/* Embed Viewer Route (Public — iframe 읽기전용, #912) */}
          <Route
            path="/embed/:token"
            element={
              <Suspense fallback={<div className="flex h-dvh items-center justify-center" />}>
                <EmbedViewer />
              </Suspense>
            }
          />

          {/* Invitation Accept Route (Public) */}
          <Route
            path="/invite/:token"
            element={
              <div className="page-enter">
                <Suspense fallback={<GenericPageSkeleton />}>
                  <InvitationAccept />
                </Suspense>
              </div>
            }
          />


          {/* 404 Not Found — unknown routes */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <ClaimCanvasModal enabled={isInitialized && isAuthenticated} />
      <AnalyticsConsent page={location.pathname === '/' && isAuthenticated ? '/home' : location.pathname} />
      <ToastContainer />
    </ErrorBoundary>
  );
}

export default App;
