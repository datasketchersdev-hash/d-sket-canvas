/**
 * SharedCanvasViewer — 공유 링크 뷰어 페이지
 * BUG-SHARE-VIEWER-001: /share/:token → 비로그인 접근 가능
 *
 * 흐름:
 * 1. GET /canvas/share/:shareId 호출
 *    200  → React Flow 읽기전용 렌더링
 *    403 (비밀번호) → 비밀번호 입력 폼 → POST /share/:token/verify → 기본 정보 표시
 *    403 (비활성)   → 비활성화 안내
 *    410 (만료)     → 만료 안내
 *    404            → 없음 안내
 *
 * #543: 비즈니스 로직 → useSharedCanvas 훅으로 추출
 */

import { useState, useCallback, useRef } from 'react';
import { Button } from '@d-sket/design-system';
import { Helmet } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  KeyRound,
  Eye,
  Lock,
  AlertCircle,
  Loader2,
  ExternalLink,
  Clock,
  ShieldOff,
  Hash,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsAuthenticated } from '@/store/authStore';
import { nodeTypes, defaultNodeConfig } from '@/components/canvas/nodes';
import { edgeTypes, defaultEdgeOptions } from '@/components/canvas/edges';
import { NodeTypesProvider } from '@/contexts/NodeTypesContext';
import { useSharedCanvas } from '@/hooks/useSharedCanvas';
import type { ShareErrorKind } from '@/hooks/useSharedCanvas';

// ─── 메인 컴포넌트 ───────────────────────────────────────────────────────────

/** #917: 모듈 수준 상수 — 렌더마다 새 객체 생성 방지 */
const NODE_TYPES_CTX_VALUE = { nodeTypes, defaultNodeConfig };

export default function SharedCanvasViewer() {
  return (
    // #917: NodeTypesProvider — 뷰어 서브트리에 nodeTypes/defaultNodeConfig 주입
    <NodeTypesProvider value={NODE_TYPES_CTX_VALUE}>
      <ReactFlowProvider>
        <SharedCanvasViewerInner />
      </ReactFlowProvider>
    </NodeTypesProvider>
  );
}

function SharedCanvasViewerInner() {
  const { t } = useTranslation('common');
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const isAuthenticated = useIsAuthenticated();

  // #543: 비즈니스 로직은 useSharedCanvas 훅에서 관리
  const {
    state,
    password,
    passwordError,
    isVerifying,
    failCount,
    lockRemaining,
    MAX_FAIL_COUNT,
    setPassword,
    setPasswordError,
    handlePasswordSubmit,
  } = useSharedCanvas(token);

  // #312: Ref for focus trap in password form
  const passwordFormRef = useRef<HTMLDivElement>(null);

  const ERROR_CONFIG: Record<
    Exclude<ShareErrorKind, 'password'>,
    { icon: React.ElementType; title: string; desc: string }
  > = {
    expired: {
      icon: Clock,
      title: t('share_viewer.error.expired'),
      desc: t('share_viewer.error.expiredDesc'),
    },
    revoked: {
      icon: ShieldOff,
      title: t('share_viewer.error.revoked'),
      desc: t('share_viewer.error.revokedDesc'),
    },
    'max-uses': {
      icon: Hash,
      title: t('share_viewer.error.maxUses'),
      desc: t('share_viewer.error.maxUsesDesc'),
    },
    'not-found': {
      icon: AlertCircle,
      title: t('share_viewer.error.notFound'),
      desc: t('share_viewer.error.notFoundDesc'),
    },
    unknown: {
      icon: AlertCircle,
      title: t('share_viewer.error.unknown'),
      desc: t('share_viewer.error.unknownDesc'),
    },
  };

  // ─── 로딩 ────────────────────────────────────────────────────────────────────
  if (state.stage === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--color-background)]">
        <div className="flex flex-col items-center gap-3 text-[var(--color-text-secondary)]">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="text-sm">{t('share_viewer.loading')}</p>
        </div>
      </div>
    );
  }

  // ─── 에러 ────────────────────────────────────────────────────────────────────
  if (state.stage === 'error') {
    const cfg = ERROR_CONFIG[state.kind as Exclude<ShareErrorKind, 'password'>] ?? ERROR_CONFIG.unknown;
    const Icon = cfg.icon;

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-background)] p-4">
        <p className="mb-8 text-lg font-bold tracking-tight text-[var(--color-text-primary)]">D-Sket</p>
        <div className="w-full max-w-md rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-surface-2)]">
            <Icon className="h-6 w-6 text-[var(--color-text-secondary)]" />
          </div>
          <h1 className="mb-2 text-lg font-semibold text-[var(--color-text-primary)]">{cfg.title}</h1>
          <p className="mb-6 text-sm text-[var(--color-text-secondary)]">{cfg.desc}</p>
          <Button asChild>
            <Link to="/">{t('share_viewer.goBack')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  // ─── 비밀번호 입력 ────────────────────────────────────────────────────────────
  if (state.stage === 'password') {
    return (
      <>
        <Helmet>
          <title>{`${t('share_viewer.passwordProtected')} — D-Sket Canvas`}</title>
          <meta property="og:title" content={`${t('share_viewer.passwordProtected')} — D-Sket Canvas`} />
          <meta property="og:type" content="article" />
          <meta property="og:site_name" content="D-Sket Canvas" />
          <meta property="og:description" content={t('share_viewer.enterPassword')} />
          <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
        </Helmet>
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--color-background)] p-4">
        <p className="mb-8 text-lg font-bold tracking-tight text-[var(--color-text-primary)]">D-Sket</p>
        {/* #312: role="dialog" + aria-modal for basic focus trap semantics */}
        <div
          ref={passwordFormRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('share_viewer.passwordProtected')}
          className="w-full max-w-sm rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-8"
        >
          <div className="mb-6 flex flex-col items-center gap-3 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-surface-2)]">
              <Lock className="h-6 w-6 text-[var(--color-text-secondary)]" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t('share_viewer.passwordProtected')}
              </h1>
              <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                {t('share_viewer.enterPassword')}
              </p>
            </div>
          </div>
          {/* #879: 5회 실패 잠금 안내 */}
          {failCount >= MAX_FAIL_COUNT && lockRemaining > 0 && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-error-200 bg-error-50 dark:border-error-800 dark:bg-error-900/20 p-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-error-500" aria-hidden="true" />
              <p className="text-xs text-error-700 dark:text-error-400">
                {t('share_viewer.tooManyAttempts', '너무 많이 시도했습니다. 잠시 후 다시 시도해 주세요.')}
                {' '}({lockRemaining}{t('share_viewer.seconds', '초')})
              </p>
            </div>
          )}
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label htmlFor="share-password-input" className="sr-only">
                {t('share_viewer.passwordPlaceholder')}
              </label>
              <input
                id="share-password-input"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError('');
                }}
                // #322: Explicit Enter key handler for a11y (form.onSubmit handles it natively,
                // but some virtual keyboards / assistive tech may not trigger form submission)
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handlePasswordSubmit(e as unknown as React.FormEvent);
                  }
                }}
                placeholder={t('share_viewer.passwordPlaceholder')}
                aria-label={t('share_viewer.passwordPlaceholder')}
                aria-describedby={passwordError ? 'share-password-error' : undefined}
                aria-invalid={passwordError ? true : undefined}
                autoFocus
                autoComplete="current-password"
                disabled={lockRemaining > 0 || isVerifying}
                className={cn(
                  'w-full rounded-lg border px-3 py-2.5 text-sm',
                  'bg-[var(--color-input-bg)] text-[var(--color-text-primary)]',
                  'placeholder:text-[var(--color-text-placeholder)]',
                  'outline-none transition-colors',
                  lockRemaining > 0 || isVerifying
                    ? 'opacity-50 cursor-not-allowed border-[var(--color-border)]'
                    : passwordError
                      ? 'border-error-500 focus:border-error-500'
                      : 'border-[var(--color-border)] focus:border-[var(--color-primary)]',
                )}
              />
              {passwordError && lockRemaining === 0 && (
                <p id="share-password-error" role="alert" className="mt-1.5 flex items-center gap-1 text-xs text-error-500">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {passwordError}
                  {/* 지수 백오프 딜레이 표시 (5회 미만 실패 시) */}
                  {failCount > 0 && failCount < MAX_FAIL_COUNT && lockRemaining === 0 && (
                    <span className="ml-1 text-[var(--color-text-tertiary)]">
                      ({failCount}/{MAX_FAIL_COUNT - 1})
                    </span>
                  )}
                </p>
              )}
            </div>
            <Button
              type="submit"
              disabled={isVerifying || !password.trim() || lockRemaining > 0}
              className="w-full"
            >
              {isVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {isVerifying
                ? t('share_viewer.verifying')
                : lockRemaining > 0
                  ? `${lockRemaining}${t('share_viewer.seconds', '초')} ${t('share_viewer.wait', '후 재시도')}`
                  : t('share_viewer.enter')}
            </Button>
          </form>
        </div>
      </div>
      </>
    );
  }

  // ─── Ready-basic (비밀번호 인증 후 — nodes/edges 없음) ────────────────────────
  if (state.stage === 'ready-basic') {
    const { canvas, role } = state;
    const basicTitle = canvas?.name ?? t('share_viewer.canvas');
    return (
      <>
        <Helmet>
          <title>{`${basicTitle} — D-Sket Canvas`}</title>
          <meta property="og:title" content={`${basicTitle} — D-Sket Canvas`} />
          <meta property="og:type" content="article" />
          <meta property="og:site_name" content="D-Sket Canvas" />
          {canvas?.description && <meta property="og:description" content={canvas.description} />}
          <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
        </Helmet>
        <ReadOnlyLayout
          title={basicTitle}
          description={canvas?.description}
          role={role}
          canvasId={canvas?.id}
          token={token}
          isAuthenticated={isAuthenticated}
          onNavigate={(id) => navigate(`/canvas/${id}`)}
        >
          {/* #410: 비밀번호 인증 성공 후 fade-in 전환 애니메이션 */}
          <div className="flex flex-1 items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="flex flex-col items-center gap-3 text-center">
              <Eye className="h-8 w-8 text-[var(--color-text-placeholder)]" />
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('share_viewer.viewInEditor')}
              </p>
            </div>
          </div>
        </ReadOnlyLayout>
      </>
    );
  }

  // ─── Ready — React Flow 읽기전용 뷰어 ────────────────────────────────────────
  const { nodes, edges, title, canvasId, role } = state;

  return (
    <>
      <Helmet>
        <title>{`${title} — D-Sket Canvas`}</title>
        <meta property="og:title" content={`${title} — D-Sket Canvas`} />
        <meta property="og:type" content="article" />
        <meta property="og:site_name" content="D-Sket Canvas" />
        <meta property="og:description" content={t('share_viewer.readOnly')} />
        <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
      </Helmet>
      <ReadOnlyLayout
        title={title}
        role={role}
        canvasId={canvasId}
        token={token}
        isAuthenticated={isAuthenticated}
        onNavigate={(id) => navigate(`/canvas/${id}`)}
      >
        {/* React Flow 읽기전용 */}
        {/* BUG-SHARE-VIEWER-002: flex-1으로 부모(h-dvh) 잔여 공간 점유 */}
        {/* #410: 콘텐츠 진입 시 fade-in 애니메이션 */}
        <div className="flex-1 relative min-h-0 animate-in fade-in duration-300">
          <ReactFlow
            nodes={nodes.map((n) => ({
              ...n,
              // BUG-SHARE-VIEWER-002: BE 응답에서 position null/undefined 방어
              position: n.position ?? { x: 0, y: 0 },
            }))}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            /* 읽기전용 제약 */
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            /* 탐색 허용 */
            panOnDrag
            zoomOnScroll
            zoomOnPinch
            preventScrolling
            /* UI 단순화 */
            proOptions={{ hideAttribution: true }}
            className="bg-[var(--color-canvas-bg)]"
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} className="opacity-30" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </ReadOnlyLayout>
    </>
  );
}

// ─── 레이아웃 컴포넌트 ────────────────────────────────────────────────────────

interface ReadOnlyLayoutProps {
  title: string;
  description?: string | null;
  role: string;
  canvasId?: string;
  token?: string;
  isAuthenticated: boolean;
  onNavigate: (id: string) => void;
  children: React.ReactNode;
}

const SS_CTA_KEY = 'share_cta_dismissed';

function ReadOnlyLayout({
  title,
  description,
  role,
  canvasId,
  token,
  isAuthenticated,
  onNavigate,
  children,
}: ReadOnlyLayoutProps) {
  const { t } = useTranslation('common');
  const [ctaDismissed, setCtaDismissed] = useState<boolean>(() => {
    try { return sessionStorage.getItem(SS_CTA_KEY) === 'true'; } catch { return false; }
  });
  const dismissCta = useCallback(() => {
    try { sessionStorage.setItem(SS_CTA_KEY, 'true'); } catch { /* storage 접근 실패는 무시 */ }
    setCtaDismissed(true);
  }, []);

  const ROLE_LABEL: Record<string, string> = {
    owner: t('share_viewer.role.owner'),
    editor: t('share_viewer.role.editor'),
    commenter: t('share_viewer.role.commenter'),
    viewer: t('share_viewer.role.viewer'),
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--color-background)] touch-none">
      {/* 읽기 전용 배너 */}
      <div className="flex items-center justify-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-1.5">
        <Eye className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
          {t('share_viewer.readOnly')}
        </p>
      </div>

      {/* 헤더 */}
      <header className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2.5 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-[var(--color-text-primary)] leading-tight truncate">
              {title}
            </h1>
            {description && (
              <p className="text-xs text-[var(--color-text-secondary)] line-clamp-1">{description}</p>
            )}
          </div>
          {role && (
            <span className="ml-1 hidden shrink-0 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)] sm:inline-flex">
              {ROLE_LABEL[role] ?? role}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 ml-2">
          {isAuthenticated && canvasId ? (
            <Button
              size="sm"
              onClick={() => onNavigate(canvasId)}
              className="text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('share_viewer.openInEditor')}
            </Button>
          ) : (
            <Link
              to={`/auth/login?redirect=/share/${token}`}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-hover)] transition-colors"
            >
              {t('login')}
            </Link>
          )}
          <Link to="/" className="text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors">
            D-Sket
          </Link>
        </div>
      </header>

      {children}

      {/* #135: CTA 배너 — 비인증 사용자에게 가입 유도 (세션 내 닫기 가능) */}
      {!isAuthenticated && !ctaDismissed && (
        <div
          className="relative flex items-center justify-center gap-3 border-t border-[var(--color-border)] bg-gradient-to-r from-blue-50 via-white to-purple-50 dark:from-blue-950/30 dark:via-[var(--color-surface)] dark:to-purple-950/30 px-4 py-3"
        >
          <p className="text-sm text-[var(--color-text-secondary)] text-center">
            {t('share_viewer.cta.message')}
          </p>
          <Button asChild size="sm" className="shrink-0 px-4">
            <Link to="/auth/register">{t('share_viewer.cta.action')}</Link>
          </Button>
          <button
            onClick={dismissCta}
            aria-label={t('share_viewer.cta.dismiss')}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-secondary)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
