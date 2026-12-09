import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { memo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HelpCircle,
  LogIn,
  Home,
  Plus,
} from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { UserMenu } from '@components/auth';
import { NotificationBell } from '@components/notification';
// PERF-001: 직접 경로 import — @/store 인덱스로 canvasStore chain이 Layout 청크에 포함되는 것 방지
import { usePermissionVM } from '@/hooks/mvvm/usePermissionVM';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { cn } from '@/lib/utils';
import { useTheme } from '@/hooks/useTheme';

/**
 * Main application layout — aside 제거 (UX-ASIDE-001)
 * 로고/nav가 헤더에 통합됨
 */
const Layout = memo(function Layout() {
  const { t } = useTranslation('common');
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthVM();

  // Initialize theme on app mount (applies saved/system theme to DOM)
  useTheme();

  // FE-TEMPLATE-001: "새 캔버스" → TemplatePickerModal 경유
  // PERF-001 유지: Layout 번들에 TemplateGallery 포함 방지 — URL 파라미터 방식으로 Home에 위임
  const handleCreateCanvas = () => {
    navigate('/?openTemplate=1');
  };

  // Workspace state
  const { fetchDefaultWorkspace } = usePermissionVM();

  useEffect(() => {
    if (isAuthenticated) {
      fetchDefaultWorkspace();
    }
  }, [isAuthenticated, fetchDefaultWorkspace]);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-lg px-4 lg:px-6">
        {/* Left: Logo + Nav */}
        <div className="flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-ai">
              <span className="text-base font-bold text-white">D</span>
            </div>
            <span className="hidden sm:block text-base font-semibold text-gradient-ai">D-Sket Canvas</span>
          </Link>

          {/* Nav — Home */}
          <nav className="hidden sm:flex items-center gap-1">
            <Link
              to="/"
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                location.pathname === '/'
                  ? 'bg-[var(--color-button-selected)] text-[var(--color-button-selected-foreground)]'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]'
              )}
            >
              <Home className="h-4 w-4" />
              {t('nav.home')}
            </Link>
          </nav>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {isAuthenticated && (
            <>
              {/* DS-UX-ASIDE-001: Plus 아이콘 추가, 텍스트 xs 이하 숨김 */}
              <Button
                variant="primary"
                size="sm"
                onClick={handleCreateCanvas}
                className="gap-1.5"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {t('home:actions.newCanvas')}
                </span>
              </Button>
              <NotificationBell />
              <Link
                to="/help"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)] transition-colors"
                title={t('nav.helpCenter')}
              >
                <HelpCircle className="h-5 w-5" />
              </Link>
            </>
          )}

          {/* Auth section */}
          {isAuthenticated && user ? (
            <UserMenu />
          ) : (
            <Button variant="outline" size="sm" asChild>
              <Link to="/auth/login">
                <LogIn className="h-4 w-4" />
                {t('auth:login.submit')}
              </Link>
            </Button>
          )}
        </div>
      </header>

      {/* Page content */}
      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
});

export default Layout;
