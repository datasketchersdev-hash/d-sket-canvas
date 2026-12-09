/**
 * TemplatePickerModal — Phase 3-B
 * Home "새 캔버스" 클릭 시 표시되는 템플릿 선택 모달
 *
 * 기능:
 * - 기존 TemplateGallery 재활용 (검색/필터/카테고리)
 * - Pro 배지 (isPremium=true 템플릿)
 * - 업그레이드 게이팅: Pro 템플릿 클릭 시 /billing 안내
 * - 빈 캔버스로 시작 옵션
 */

import { memo } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogClose } from '@d-sket/design-system';
import { X, Crown, Plus, ArrowUpRight, AlertTriangle, RefreshCw } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import TemplateGallery from '@/components/export/TemplateGallery';
import { useTemplatePickerModal } from './useTemplatePickerModal';

export interface TemplatePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 빈 캔버스 생성 콜백 (기존 createCanvas 로직) */
  onCreateBlank: () => void;
  /** 템플릿에서 캔버스 생성 완료 콜백 */
  onCreated?: (canvasId: string) => void;
  folderId?: string | null;
  /** #625: 모달 열릴 때 카테고리 필터 초기값 */
  initialCategory?: string;
}

/**
 * Phase 3-B: 템플릿 선택 모달
 */
export const TemplatePickerModal = memo(function TemplatePickerModal({
  isOpen,
  onClose,
  onCreateBlank,
  onCreated,
  initialCategory,
}: TemplatePickerModalProps) {
  const {
    t,
    loadingTemplateId,
    upgradeTemplate,
    setUpgradeTemplate,
    createError,
    handleUseTemplate,
    handleRetry,
    handleCreateBlank,
    handleUpgrade,
  } = useTemplatePickerModal({ onClose, onCreateBlank, onCreated });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="max-w-4xl max-h-[88vh]">
          {/* 헤더 */}
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-4 shrink-0">
            <div>
              <DialogTitle>
                {t('templates.createNew')}
              </DialogTitle>
              <p className="mt-0.5 text-sm text-[var(--color-text-secondary)]">
                {t('templates.createNewDesc')}
              </p>
            </div>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('templates.close')}>
                <X className="h-4 w-4" />
              </Button>
            </DialogClose>
          </div>

          {/* 빈 캔버스 옵션 */}
          <div className="px-6 pt-4 shrink-0">
            <button
              type="button"
              onClick={handleCreateBlank}
              className={cn(
                'flex w-full items-center gap-4 rounded-xl border-2 border-dashed border-[var(--color-border)]',
                'p-4 text-left transition-all duration-200',
                'hover:border-[var(--color-button-selected-border)] hover:bg-[var(--color-surface-hover)]',
                'group'
              )}
            >
              <div className="flex size-12 items-center justify-center rounded-xl border-2 border-dashed border-[var(--color-border)] bg-[var(--color-surface-hover)] transition-colors group-hover:border-[var(--color-button-selected-border)] group-hover:bg-[var(--color-button-selected)]">
                <Plus className="size-6 text-[var(--color-text-tertiary)] transition-colors group-hover:text-[color:var(--color-button-selected-foreground)]" />
              </div>
              <div>
                <p className="font-medium text-[var(--color-text-primary)]">{t('templates.blankCanvas')}</p>
                <p className="text-sm text-[var(--color-text-secondary)]">{t('templates.blankCanvasDesc')}</p>
              </div>
            </button>
          </div>

          {/* 구분선 */}
          <div className="flex items-center gap-3 px-6 py-3 shrink-0">
            <div className="h-px flex-1 bg-[var(--color-border)]" />
            <span className="text-xs text-[var(--color-text-tertiary)]">{t('templates.orSelectTemplate')}</span>
            <div className="h-px flex-1 bg-[var(--color-border)]" />
          </div>

          {/* 템플릿 생성 에러 배너 */}
          {createError && (
            <div className="mx-6 mb-2 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-800/50 dark:bg-red-950/30 shrink-0">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
              <p className="flex-1 text-sm text-red-700 dark:text-red-300">
                {t('templates.loadError')}
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-200 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t('templates.retry')}
              </button>
            </div>
          )}

          {/* 템플릿 갤러리 — 기존 컴포넌트 재활용 */}
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            <TemplateGallery
              onUseTemplate={handleUseTemplate}
              isLoadingTemplateId={loadingTemplateId}
              initialCategory={initialCategory}
            />
          </div>
      </DialogContent>

      {/* Pro 업그레이드 안내 다이얼로그 */}
      {upgradeTemplate && (
        <Dialog open onOpenChange={(open) => !open && setUpgradeTemplate(null)}>
          <DialogContent size="sm" showCloseButton={false} className="p-6 z-[60]">
              <DialogTitle className="sr-only">{t('templates.proRequired')}</DialogTitle>
              <div className="flex flex-col items-center text-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg">
                  <Crown className="h-7 w-7 text-white" />
                </div>
                <div>
                  <p className="text-base font-semibold text-[var(--color-text-primary)]">
                    {t('templates.proOnlyTemplate')}
                  </p>
                  <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                    {t('templates.proOnlyDesc', { name: upgradeTemplate.name })}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2">
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={handleUpgrade}
                  >
                    <Crown className="h-4 w-4 mr-2" />
                    {t('templates.upgradeButton')}
                    <ArrowUpRight className="h-4 w-4 ml-1" />
                  </Button>
                  <Button
                    variant="ghost"
                    className="w-full"
                    onClick={() => setUpgradeTemplate(null)}
                  >
                    {t('templates.viewFreeTemplates')}
                  </Button>
                </div>
              </div>
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
});

export default TemplatePickerModal;
