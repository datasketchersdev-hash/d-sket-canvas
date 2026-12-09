/**
 * AISettingsTab — AI 키 및 프롬프트 전략 설정 탭
 * Settings.tsx 에서 분리 (#719)
 */

import { useCallback, useRef } from 'react';
import { Sparkles, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { AIKeysSection } from '@components/settings/AIKeysSection';
import {
  useSettingsStore,
  useAIPromptStrategy,
} from '@/store';
import type { AIPromptStrategy } from '@/store';

// 모듈 레벨 상수 — 매 렌더 신규 배열 생성 방지 (useCallback deps 안정화)
const STRATEGY_OPTIONS: AIPromptStrategy[] = ['summarize', 'raw'];

export function AISettingsTab() {
  const { t } = useTranslation('settings');
  const aiPromptStrategy = useAIPromptStrategy();
  const { setAIPromptStrategy } = useSettingsStore();

  const strategyRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleStrategyKeyDown = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      const count = STRATEGY_OPTIONS.length;
      let nextIndex: number | null = null;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIndex = (index + 1) % count;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
      if (nextIndex !== null) {
        e.preventDefault();
        setAIPromptStrategy(STRATEGY_OPTIONS[nextIndex] as AIPromptStrategy);
        strategyRefs.current[nextIndex]?.focus();
      }
    },
    [setAIPromptStrategy],
  );

  return (
    <div className="flex flex-col gap-4 sm:gap-6 max-w-2xl">
      {/* AI BYOK Keys */}
      <AIKeysSection />

      {/* AI Prompt Strategy */}
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 dark:bg-primary-900/40">
            <Sparkles className="h-4 w-4 text-primary-500" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('aiPromptStrategy.title')}
          </h2>
        </div>
        <p className="text-sm text-[var(--color-text-secondary)] mb-5 ml-11">
          {t('aiPromptStrategy.description')}
        </p>

        <div role="radiogroup" aria-label={t('aiPromptStrategy.title')} className="space-y-3">
          {STRATEGY_OPTIONS.map((strategy, index) => (
            <button
              key={strategy}
              ref={(el) => { strategyRefs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={aiPromptStrategy === strategy}
              tabIndex={aiPromptStrategy === strategy ? 0 : -1}
              onClick={() => setAIPromptStrategy(strategy)}
              onKeyDown={(e) => handleStrategyKeyDown(e, index)}
              className={cn(
                'w-full flex items-start gap-3 rounded-lg border-2 px-4 py-3.5 text-left transition-all',
                'focus-visible:outline-none',
                aiPromptStrategy === strategy
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] shadow-sm'
                  : 'border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface)]'
              )}
            >
              <div
                className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                style={{
                  borderColor: aiPromptStrategy === strategy
                    ? 'var(--color-button-selected-border)'
                    : 'var(--color-border)',
                }}
              >
                {aiPromptStrategy === strategy && (
                  <div className="h-2 w-2 rounded-full bg-[var(--color-button-selected-foreground)]" />
                )}
              </div>
              <div className="flex-1">
                <p className={cn(
                  'text-sm font-semibold leading-tight',
                  aiPromptStrategy === strategy
                    ? 'text-[var(--color-button-selected-foreground)]'
                    : 'text-[var(--color-text-primary)]'
                )}>
                  {t(`aiPromptStrategy.${strategy}.label`)}
                </p>
                <p className="text-xs text-[var(--color-text-tertiary)] mt-0.5 leading-relaxed">
                  {t(`aiPromptStrategy.${strategy}.description`)}
                </p>
              </div>
              {aiPromptStrategy === strategy && (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[var(--color-button-selected-foreground)]" />
              )}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
