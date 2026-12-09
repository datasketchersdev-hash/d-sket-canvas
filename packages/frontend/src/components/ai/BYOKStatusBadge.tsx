/**
 * BYOK Status Badge
 * DS-BYOK-001: AI 기능 영역에 표시되는 API Key 연결 상태 배지 (3종)
 *
 * 1. BYOK 등록됨:  "🔑 내 키 연결됨 · 무제한" (primary 강조)
 * 2. Pro 미등록:   "⚡ 월 50회"              (neutral)
 * 3. Free 미등록:  "🔒 Pro 플랜 필요"         (warning/upgrade)
 */

import { useTranslation } from 'react-i18next';
import { KeyRound, Infinity as InfinityIcon, Zap, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AIProvider } from '@/lib/api/aiKeys';
import { useBYOKStatusBadgeVM } from '@/hooks/mvvm/useBYOKStatusBadgeVM';

// ─── 타입 ────────────────────────────────────────────────────────────────────

export type BYOKBadgeSize = 'sm' | 'md';
export type BYOKBadgeVariant = 'connected' | 'pro-limit' | 'upgrade';

interface BYOKStatusBadgeProps {
  /** 특정 프로바이더 키 등록 여부만 확인할 경우 (없으면 any provider) */
  provider?: AIProvider;
  size?: BYOKBadgeSize;
  className?: string;
}

// ─── 컴포넌트 ────────────────────────────────────────────────────────────────

/**
 * BYOKStatusBadge
 *
 * 플랜 + BYOK 등록 여부에 따라 3종 중 하나를 표시합니다.
 *
 * @example
 * ```tsx
 * // 다이얼로그 푸터에 배치
 * <BYOKStatusBadge />
 *
 * // 특정 프로바이더만 체크
 * <BYOKStatusBadge provider="anthropic" size="sm" />
 * ```
 */
export function BYOKStatusBadge({
  provider,
  size = 'md',
  className,
}: BYOKStatusBadgeProps) {
  const { t } = useTranslation('settings');
  const { variant, isLoading } = useBYOKStatusBadgeVM({ provider });

  if (isLoading || variant == null) return null;

  // ── 1. BYOK 등록됨 ──────────────────────────────────────────────
  if (variant === 'connected') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full font-medium',
          'bg-primary-50 text-primary-700 border border-primary-200',
          'dark:bg-primary-900/30 dark:text-primary-300 dark:border-primary-700',
          size === 'sm'
            ? 'gap-1 px-2 py-0.5 text-xs'
            : 'gap-1.5 px-2.5 py-1 text-xs',
          className
        )}
        title={t('aiKeys.badge.connectedTitle')}
      >
        <KeyRound
          className={cn('shrink-0', size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5')}
        />
        <span>{t('aiKeys.badge.connected')}</span>
        <span className="text-primary-400 dark:text-primary-500">·</span>
        <InfinityIcon
          className={cn('shrink-0', size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5')}
        />
        <span>{t('aiKeys.badge.unlimited')}</span>
      </span>
    );
  }

  // ── 2. Pro 플랜 미등록 ──────────────────────────────────────────
  if (variant === 'pro-limit') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full font-medium',
          'bg-[var(--color-surface)] text-[var(--color-text-secondary)] border border-[var(--color-border)]',
          size === 'sm'
            ? 'gap-1 px-2 py-0.5 text-xs'
            : 'gap-1.5 px-2.5 py-1 text-xs',
          className
        )}
        title={t('aiKeys.badge.proLimitTitle')}
      >
        <Zap
          className={cn('shrink-0', size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5')}
        />
        <span>{t('aiKeys.badge.proLimit')}</span>
      </span>
    );
  }

  // ── 3. Free 플랜 미등록 → 업그레이드 유도 ────────────────────────
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full font-medium',
        'bg-warning-50 text-warning-700 border border-warning-200',
        'dark:bg-warning-950 dark:text-warning-400 dark:border-warning-700',
        size === 'sm'
          ? 'gap-1 px-2 py-0.5 text-xs'
          : 'gap-1.5 px-2.5 py-1 text-xs',
        className
      )}
      title={t('aiKeys.badge.upgradeTitle')}
    >
      <Lock
        className={cn('shrink-0', size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5')}
      />
      <span>{t('aiKeys.badge.upgradeRequired')}</span>
    </span>
  );
}

export default BYOKStatusBadge;
