/**
 * MobileGestureOnboarding — 모바일 첫 접속 시 한 번만 표시되는 제스처 가이드
 *
 * DS-MOBILE-001 / FE-MOBILE-UX-001: Phase 2
 *
 * ## 동작
 * - localStorage 'mobile-gesture-onboarded' 키 확인
 * - 이미 봤으면 null 반환 (렌더링 없음)
 * - "확인" 버튼 클릭 시 localStorage 저장 + onDismiss 호출
 *
 * ## 조건
 * - sm:hidden — 모바일(640px 미만)에서만 표시
 */

import { Hand, ArrowRight, ZoomIn, Fingerprint } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useMobileGestureOnboarding } from './useMobileGestureOnboarding';

// ─── Props ─────────────────────────────────────────────────────────────────

export interface MobileGestureOnboardingProps {
  onDismiss: () => void;
}

// ─── GestureItem ───────────────────────────────────────────────────────────

interface GestureItemProps {
  icon: React.ReactNode;
  label: string;
  description: string;
}

function GestureItem({ icon, label, description }: GestureItemProps) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
          'bg-primary-100 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400',
        )}
      >
        {icon}
      </div>
      <div>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">{label}</p>
        <p className="text-xs text-[var(--color-text-secondary)]">{description}</p>
      </div>
    </div>
  );
}

// ─── MobileGestureOnboarding ────────────────────────────────────────────────

export function MobileGestureOnboarding({ onDismiss }: MobileGestureOnboardingProps) {
  const { seen, handleDismiss, t } = useMobileGestureOnboarding(onDismiss);

  if (seen) return null;

  return (
    // sm:hidden — 모바일에서만 표시
    <div
      className={cn(
        'sm:hidden',
        'fixed inset-0 z-[100] flex items-end justify-center',
        'bg-black/40 backdrop-blur-sm',
        'animate-in fade-in duration-200',
      )}
      role="dialog"
      aria-modal="true"
      aria-label={t('gestureOnboarding.ariaLabel')}
    >
      <div
        className={cn(
          'w-full max-w-sm mx-4 mb-8',
          'rounded-3xl border border-[var(--color-border)]',
          'bg-[var(--color-surface)] shadow-2xl',
          'animate-in slide-in-from-bottom-4 duration-300',
        )}
      >
        {/* 헤더 */}
        <div className="px-6 pt-6 pb-2">
          <div className="mb-4 flex items-center gap-3">
            <div
              className={cn(
                'flex h-12 w-12 items-center justify-center rounded-2xl',
                'bg-primary-500 text-white shadow-lg',
              )}
            >
              <Fingerprint className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                {t('gestureOnboarding.title')}
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {t('gestureOnboarding.subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* 제스처 목록 */}
        <div className="flex flex-col gap-4 px-6 pb-4">
          <GestureItem
            icon={<Hand className="h-5 w-5" />}
            label={t('gestureOnboarding.move.label')}
            description={t('gestureOnboarding.move.description')}
          />
          <GestureItem
            icon={<ArrowRight className="h-5 w-5" />}
            label={t('gestureOnboarding.dragNode.label')}
            description={t('gestureOnboarding.dragNode.description')}
          />
          <GestureItem
            icon={<ZoomIn className="h-5 w-5" />}
            label={t('gestureOnboarding.zoom.label')}
            description={t('gestureOnboarding.zoom.description')}
          />
        </div>

        {/* 구분선 */}
        <div className="mx-6 h-px bg-[var(--color-border)]" />

        {/* 확인 버튼 */}
        <div className="px-6 py-4">
          <Button
            type="button"
            onClick={handleDismiss}
            size="lg"
            className="w-full rounded-xl"
          >
            {t('gestureOnboarding.dismiss')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default MobileGestureOnboarding;
