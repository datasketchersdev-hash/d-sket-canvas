/**
 * AIGenerateInline — #1155 MVVM View → #1288 Dialog(variant=ai) 마이그레이션
 *
 * View 전용: useAIGenerateInline ViewModel 훅에서 반환된 state/callbacks만 받아 렌더링.
 * 비즈니스 로직 없음.
 *
 * 변경 (#1288):
 * - 자체 컨테이너(div + border + shadow) 제거 → Dialog variant=ai 사용
 * - 모바일 ≤768px에서 Dialog가 자동으로 BottomSheet로 전환
 * - ESC, 외부 클릭, focus trap은 Dialog가 처리
 */

import { memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Loader2, Crown, AlertTriangle } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
  DialogFooter,
} from '@d-sket/design-system';
import { Button } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useAiKeys } from '@/hooks/useAiKeys';
import { PROVIDER_INFO } from '@/lib/ai/providerModels';
import { useAIGenerateInline } from '@/hooks/useAIGenerateInline';
import PromptInput from './PromptInput';
import CreditDisplay from './CreditDisplay';
import ProviderModelSelector from './ProviderModelSelector';
import DiagramTypeChips from './DiagramTypeChips';
import type { Language, DiagramType } from '@/types/ai';

export interface AIGenerateInlineProps {
  canvasId: string;
  /** Dialog open state — controlled from parent */
  open: boolean;
  onClose: () => void;
  language?: Language;
}

export const AIGenerateInline = memo(function AIGenerateInline({
  canvasId,
  open,
  onClose,
  language = 'en',
}: AIGenerateInlineProps) {
  const navigate = useNavigate();
  const { keys: aiKeyInfos, isByokActive } = useAiKeys();
  const registeredProviders = aiKeyInfos.map((k) => k.provider);

  const vm = useAIGenerateInline({ canvasId, language });

  const handleUpgrade = () => navigate('/billing');

  // Dialog open/close — 생성 중에는 닫기 방지
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen && !vm.isGenerating && !vm.isRecommending) {
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="ai"
        size="sm"
        showCloseButton={!vm.isGenerating && !vm.isRecommending}
        closeOnOutsideClick={!vm.isGenerating && !vm.isRecommending}
        aria-describedby="ai-generate-desc"
      >
        {/* Header */}
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-purple-500 to-violet-500">
                <Sparkles className="h-4 w-4 text-white" />
              </span>
              <span>AI Generate</span>
              {vm.selectedProvider !== 'default' && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium',
                    'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
                    'border border-amber-200 dark:border-amber-800'
                  )}
                  title={`BYOK: ${PROVIDER_INFO[vm.selectedProvider as keyof typeof PROVIDER_INFO]?.label ?? vm.selectedProvider}`}
                >
                  <span aria-hidden="true">🔑</span>
                  {PROVIDER_INFO[vm.selectedProvider as keyof typeof PROVIDER_INFO]?.label ?? vm.selectedProvider}
                </span>
              )}
            </span>
          </DialogTitle>
          <div className="flex items-center">
            <CreditDisplay compact byok={{ active: isByokActive }} />
          </div>
        </DialogHeader>

        {/* Body */}
        <DialogBody className="space-y-4" id="ai-generate-desc">
          {/* Diagram type — chips */}
          <div>
            <Label className="mb-2 block text-xs font-medium">
              {language === 'ko' ? '다이어그램 유형' : 'Diagram Type'}
              {vm.diagramType !== 'auto' && (
                <span className="ml-1.5 text-[10px] font-normal text-[var(--color-text-tertiary)]">
                  ({vm.diagramType})
                </span>
              )}
            </Label>
            <DiagramTypeChips
              recommendedTop3={
                vm.recommendation?.recommendedType
                  ? [vm.recommendation.recommendedType as DiagramType]
                  : undefined
              }
              selectedType={vm.diagramType !== 'auto' ? vm.diagramType : null}
              onSelect={vm.handleDiagramTypeChange}
              language={language}
              disabled={vm.isGenerating || vm.isRecommending}
            />
            {/* auto 선택 버튼 */}
            <button
              type="button"
              onClick={() => vm.handleDiagramTypeChange('auto')}
              disabled={vm.isGenerating || vm.isRecommending}
              className={cn(
                'mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium transition-all',
                vm.diagramType === 'auto'
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                  : 'border-dashed border-[var(--color-border)] text-[var(--color-text-tertiary)] hover:border-[var(--color-border-strong)] hover:text-[var(--color-text-secondary)]',
                (vm.isGenerating || vm.isRecommending) && 'cursor-not-allowed opacity-50',
              )}
            >
              <Sparkles className="h-3 w-3" />
              {language === 'ko' ? 'Auto (AI 자동 선택)' : 'Auto (AI decides)'}
            </button>
          </div>

          {/* AI Provider / Model */}
          <details className="group">
            <summary className="flex items-center justify-between cursor-pointer list-none">
              <Label className="text-xs font-medium pointer-events-none">
                {language === 'ko' ? 'AI Provider' : 'AI Provider'}
                <span className="ml-1.5 text-[10px] font-normal text-[var(--color-text-tertiary)]">
                  {vm.selectedProvider === 'default'
                    ? (language === 'ko' ? '(서버 기본)' : '(Default)')
                    : `(${vm.selectedProvider} · ${vm.selectedModel ?? ''})`}
                </span>
              </Label>
              <span className="text-[var(--color-text-tertiary)] text-xs transition-transform group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="mt-2">
              <ProviderModelSelector
                provider={vm.selectedProvider}
                model={vm.selectedModel}
                onProviderChange={vm.setSelectedProvider}
                onModelChange={vm.setSelectedModel}
                registeredProviders={registeredProviders}
                disabled={vm.isGenerating || vm.isRecommending}
                language={language}
              />
            </div>
          </details>

          {/* Context size warning */}
          {vm.showContextWarning && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs',
                vm.contextWarningLevel === 'red'
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-400'
                  : 'border-orange-200 bg-amber-50 text-amber-700 dark:border-orange-800 dark:bg-amber-950/30 dark:text-amber-400'
              )}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {language === 'ko'
                  ? `캔버스에 ${vm.nodeCount}개 노드가 있어 AI가 일부만 참조합니다. 더 정확한 결과를 위해 관련 노드만 선택 후 생성하세요.`
                  : `Canvas has ${vm.nodeCount} nodes — AI will only reference part of it. Select relevant nodes for better results.`}
              </span>
            </div>
          )}

          {/* Prompt input */}
          <div>
            <Label className="mb-2 block text-xs font-medium">
              {language === 'ko' ? '설명' : 'Describe'}
            </Label>
            <PromptInput
              value={vm.prompt}
              onChange={vm.setPrompt}
              placeholder={
                language === 'ko'
                  ? '생성하고 싶은 다이어그램을 설명해주세요...'
                  : 'Describe what you want to create...'
              }
              maxLength={vm.maxPromptLength}
              minLength={10}
              rows={3}
              disabled={vm.isGenerating || vm.isRecommending}
            />
          </div>

          {/* AI 추천 reasoning */}
          {vm.recommendation && !vm.isRecommending && !vm.isGenerating && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 px-3 py-2 space-y-1">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" />
                <p className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                  {language === 'ko'
                    ? `AI 추천: ${vm.recommendation.recommendedType}`
                    : `AI suggested: ${vm.recommendation.recommendedType}`}
                </p>
              </div>
              <p className="text-[10px] text-[var(--color-text-secondary)] leading-relaxed">
                {vm.recommendation.reasoning}
              </p>
            </div>
          )}
        </DialogBody>

        {/* Footer — action buttons */}
        <DialogFooter>
          {vm.isUpgradeRequired ? (
            <div className="flex w-full flex-col gap-2">
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                <Crown className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {language === 'ko'
                    ? 'AI 생성은 Pro 플랜 이상에서 사용 가능합니다.'
                    : 'AI generation requires a Pro plan.'}
                </span>
              </div>
              <Button variant="primary" className="w-full" onClick={handleUpgrade}>
                <Crown className="h-4 w-4 mr-2" />
                {language === 'ko' ? 'Pro로 업그레이드' : 'Upgrade to Pro'}
              </Button>
            </div>
          ) : (
            <div className="flex w-full flex-col gap-2">
              {(vm.generationError || vm.recommendError) && (
                <p className="text-xs text-red-500 text-center">
                  {vm.recommendError || vm.generationError}
                </p>
              )}
              <Button
                variant="primary"
                className="w-full"
                onClick={vm.handleGenerate}
                disabled={!vm.canGenerate}
                isLoading={vm.isGenerating || vm.isRecommending}
              >
                {(vm.isGenerating || vm.isRecommending) ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {vm.generateButtonLabel}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 mr-2" />
                    {vm.generateButtonLabel}
                  </>
                )}
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
});

export default AIGenerateInline;
