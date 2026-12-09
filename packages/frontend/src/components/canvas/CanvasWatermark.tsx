/**
 * CanvasWatermark (#923)
 *
 * Free 플랜 사용자에게만 캔버스 우하단에 표시되는 워터마크 + Pro 업그레이드 CTA.
 * - Pro/Enterprise 사용자에게는 렌더링되지 않음
 * - 클릭 시 /billing?tab=plans 로 이동
 *
 * #1263: 비즈니스 로직은 useCanvasWatermark ViewModel 훅으로 추출.
 * 이 컴포넌트는 vm 결과만 소비하는 View.
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';

import { useCanvasWatermark } from '@/hooks/useCanvasWatermark';

export const CanvasWatermark = memo(function CanvasWatermark() {
  const vm = useCanvasWatermark();
  const { t } = useTranslation('canvas');

  if (!vm.shouldRender) return null;

  return (
    <button
      type="button"
      onClick={vm.handleUpgrade}
      aria-label={t('watermark.upgradeToRemove')}
      className="group flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] px-3 py-1.5 text-xs text-[var(--color-text-tertiary)] shadow-sm backdrop-blur-md transition-all hover:border-[var(--color-button-selected-border)] hover:text-[var(--color-text-primary)] hover:shadow-md"
    >
      <span className="font-medium">Made with D-Sket</span>
      <span className="flex items-center gap-1 rounded-md bg-[var(--color-button-selected)] px-1.5 py-0.5 text-[10px] font-semibold text-[color:var(--color-button-selected-foreground)] transition-colors group-hover:bg-[var(--color-button-primary)] group-hover:text-[color:var(--color-button-primary-foreground)]">
        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
        Pro
      </span>
    </button>
  );
});

export default CanvasWatermark;
