/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * WelcomeModal (#128)
 *
 * Shown to new users on first visit to an empty home.
 * Redesigned: feature highlights + dual CTA (Browse Templates / Blank Canvas).
 * Canvas creation logic moved to parent (Home.tsx) via props.
 */

import { useCallback } from 'react';
import { Button } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';
import { Sparkles, Users, Layout, Plus, ArrowRight, X } from 'lucide-react';

const LS_KEY = 'welcome_dismissed';

interface WelcomeModalProps {
  onDismiss?: () => void;
  /** Opens TemplatePickerModal in the parent */
  onOpenTemplate: () => void;
  /** Creates a blank canvas in the parent */
  onCreateBlank: () => void;
}

export function WelcomeModal({ onDismiss, onOpenTemplate, onCreateBlank }: WelcomeModalProps) {
  const { t } = useTranslation('home');

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(LS_KEY, 'true');
    } catch { /* storage 접근 실패는 무시 */ }
    onDismiss?.();
  }, [onDismiss]);

  const handleOpenTemplate = useCallback(() => {
    dismiss();
    onOpenTemplate();
  }, [dismiss, onOpenTemplate]);

  const handleCreateBlank = useCallback(() => {
    dismiss();
    onCreateBlank();
  }, [dismiss, onCreateBlank]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center ">
      <div className="relative mx-4 w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl animate-in zoom-in-95 duration-300">
        {/* Close button */}
        <button
          onClick={dismiss}
          className="absolute right-4 top-4 z-10 rounded-lg p-1 text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-secondary)] transition-colors"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Illustration header */}
        <div className="flex items-center justify-center bg-gradient-to-br from-primary-500/10 via-purple-500/10 to-pink-500/10 px-8 pt-10 pb-6">
          <div className="relative">
            <div className="flex h-28 w-44 items-center justify-center rounded-xl border-2 border-dashed border-primary-300 dark:border-primary-700 bg-white/50 dark:bg-white/5">
              <div className="grid grid-cols-3 gap-2.5 p-4">
                <div className="h-6 w-6 rounded-lg bg-blue-400/60" />
                <div className="h-6 w-6 rounded-full bg-purple-400/60" />
                <div className="h-6 w-6 rounded-lg bg-pink-400/60" />
                <div className="col-span-2 h-3 rounded bg-primary-300/50" />
                <div className="h-3 rounded bg-green-400/50" />
              </div>
            </div>
            <div className="absolute -right-3 -top-3 flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 shadow-lg">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="px-6 pb-7 pt-5">
          <h2 className="text-center text-xl font-bold text-[var(--color-text-primary)]">
            {t('welcome.title')}
          </h2>
          <p className="mt-1.5 text-center text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {t('welcome.description')}
          </p>

          {/* Feature highlights */}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="flex flex-col items-center gap-1.5 rounded-xl bg-[var(--color-background)] p-3 text-center">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/10 dark:bg-purple-500/20">
                <Sparkles className="h-4 w-4 text-purple-500 dark:text-purple-400" />
              </div>
              <p className="text-[11px] font-semibold text-[var(--color-text-primary)] leading-tight">{t('welcome.featAI')}</p>
              <p className="text-[10px] text-[var(--color-text-tertiary)] leading-tight">{t('welcome.featAIDesc')}</p>
            </div>
            <div className="flex flex-col items-center gap-1.5 rounded-xl bg-[var(--color-background)] p-3 text-center">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 dark:bg-blue-500/20">
                <Layout className="h-4 w-4 text-blue-500 dark:text-blue-400" />
              </div>
              <p className="text-[11px] font-semibold text-[var(--color-text-primary)] leading-tight">{t('welcome.featTemplates')}</p>
              <p className="text-[10px] text-[var(--color-text-tertiary)] leading-tight">{t('welcome.featTemplatesDesc')}</p>
            </div>
            <div className="flex flex-col items-center gap-1.5 rounded-xl bg-[var(--color-background)] p-3 text-center">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-500/10 dark:bg-green-500/20">
                <Users className="h-4 w-4 text-green-500 dark:text-green-400" />
              </div>
              <p className="text-[11px] font-semibold text-[var(--color-text-primary)] leading-tight">{t('welcome.featCollab')}</p>
              <p className="text-[10px] text-[var(--color-text-tertiary)] leading-tight">{t('welcome.featCollabDesc')}</p>
            </div>
          </div>

          {/* CTAs */}
          <div className="mt-5 flex flex-col gap-2.5">
            <Button
              type="button"
              onClick={handleOpenTemplate}
              className="min-h-[44px] w-full rounded-xl"
            >
              <Layout className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('welcome.browseTemplates')}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleCreateBlank}
              className="min-h-[44px] w-full rounded-xl"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('welcome.startBlank')}</span>
            </Button>

            <button
              onClick={dismiss}
              className="text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] transition-colors pt-0.5"
            >
              {t('welcome.skip')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function isWelcomeDismissed(): boolean {
  try {
    return localStorage.getItem(LS_KEY) === 'true';
  } catch {
    return true;
  }
}

export function resetWelcome(): void {
  try {
    localStorage.removeItem(LS_KEY);
  } catch { /* storage 접근 실패는 무시 */ }
}
