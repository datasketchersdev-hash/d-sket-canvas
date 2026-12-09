/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * OnboardingTutorial (#94, #128 i18n)
 *
 * Step-by-step tooltip overlay for first-time canvas users.
 * 4 steps: Add Node → AI Generate → Meeting → Share
 * localStorage-based completion tracking.
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { Button } from '@d-sket/design-system';
import { PlusCircle, Sparkles, Mic, Share2, ChevronRight, X, PartyPopper } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

const LS_KEY = 'onboarding_completed';

interface OnboardingStep {
  id: string;
  icon: React.ReactNode;
  titleKey: string;
  descriptionKey: string;
  /** CSS selector for the target element to highlight */
  targetSelector?: string;
  /** Position of tooltip relative to target */
  position: 'bottom' | 'top' | 'left' | 'right' | 'center';
}

const STEPS: OnboardingStep[] = [
  {
    id: 'add-node',
    icon: <PlusCircle className="h-6 w-6 text-blue-500" />,
    titleKey: 'onboarding.steps.addNode.title',
    descriptionKey: 'onboarding.steps.addNode.description',
    position: 'center',
  },
  {
    id: 'ai-generate',
    icon: <Sparkles className="h-6 w-6 text-purple-500" />,
    titleKey: 'onboarding.steps.aiGenerate.title',
    descriptionKey: 'onboarding.steps.aiGenerate.description',
    targetSelector: '[data-testid="toolbar-ai-btn"]',
    position: 'bottom',
  },
  {
    id: 'meeting',
    icon: <Mic className="h-6 w-6 text-red-500" />,
    titleKey: 'onboarding.steps.meeting.title',
    descriptionKey: 'onboarding.steps.meeting.description',
    position: 'center',
  },
  {
    id: 'share',
    icon: <Share2 className="h-6 w-6 text-green-500" />,
    titleKey: 'onboarding.steps.share.title',
    descriptionKey: 'onboarding.steps.share.description',
    position: 'center',
  },
];

interface OnboardingTutorialProps {
  /** Force show even if completed (for Settings "다시 보기") */
  forceShow?: boolean;
  onComplete?: () => void;
}

export const OnboardingTutorial = memo(function OnboardingTutorial({
  forceShow = false,
  onComplete,
}: OnboardingTutorialProps) {
  const { t } = useTranslation('canvas');
  const [currentStep, setCurrentStep] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  // Check if onboarding was already completed
  useEffect(() => {
    if (forceShow) {
      setIsVisible(true);
      setCurrentStep(0);
      setIsCompleted(false);
      return;
    }

    try {
      const completed = localStorage.getItem(LS_KEY) === 'true';
      if (!completed) {
        // Delay showing to let canvas render first
        const timer = setTimeout(() => setIsVisible(true), 1500);
        return () => clearTimeout(timer);
      }
    } catch {
      // localStorage unavailable — don't show
    }
  }, [forceShow]);

  const handleNext = useCallback(() => {
    if (currentStep < STEPS.length - 1) {
      setCurrentStep((s) => s + 1);
    } else {
      // Complete!
      setIsCompleted(true);
      try { localStorage.setItem(LS_KEY, 'true'); } catch { /* storage 접근 실패는 무시 */ }
      setTimeout(() => {
        setIsVisible(false);
        onComplete?.();
      }, 2000);
    }
  }, [currentStep, onComplete]);

  const handleSkip = useCallback(() => {
    try { localStorage.setItem(LS_KEY, 'true'); } catch { /* storage 접근 실패는 무시 */ }
    setIsVisible(false);
    onComplete?.();
  }, [onComplete]);

  if (!isVisible) return null;

  const step = STEPS[currentStep];
  if (!step) return null;

  // Completion celebration
  if (isCompleted) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center ">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl p-8 shadow-xl animate-in zoom-in-95 duration-300">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-yellow-400 to-orange-500">
            <PartyPopper className="h-8 w-8 text-white" />
          </div>
          <h2 className="text-xl font-bold text-[var(--color-text-primary)]">
            {t('onboarding.complete.title')}
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)] text-center max-w-[280px]">
            {t('onboarding.complete.description')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-[100] " onClick={handleSkip} />

      {/* Tooltip card */}
      <div className="fixed inset-0 z-[101] flex items-center justify-center pointer-events-none pb-[env(safe-area-inset-bottom,0px)] pt-[env(safe-area-inset-top,0px)]">
        <div className="pointer-events-auto w-full mx-4 sm:max-w-md max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl overflow-hidden">
          {/* Progress bar */}
          <div className="h-1 bg-[var(--color-border)]">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-300"
              style={{ width: `${((currentStep + 1) / STEPS.length) * 100}%` }}
            />
          </div>

          <div className="p-6">
            {/* Step counter */}
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-medium text-[var(--color-text-tertiary)]">
                {currentStep + 1} / {STEPS.length}
              </span>
              <button
                onClick={handleSkip}
                className="flex items-center gap-1 text-xs text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] transition-colors"
              >
                {t('onboarding.skip')} <X className="h-3 w-3" />
              </button>
            </div>

            {/* Icon + Content */}
            <div className="flex flex-col items-center text-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-surface-raised,var(--color-border))]">
                {step.icon}
              </div>
              <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t(step.titleKey)}
              </h3>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {t(step.descriptionKey)}
              </p>
            </div>

            {/* Step indicators */}
            <div className="flex justify-center gap-1.5 mt-5 mb-4">
              {STEPS.map((_, i) => (
                <div
                  key={i}
                  className={cn(
                    'h-1.5 rounded-full transition-all duration-300',
                    i === currentStep ? 'w-6 bg-primary-500' : 'w-1.5 bg-[var(--color-border)]',
                  )}
                />
              ))}
            </div>

            {/* Action button */}
            <Button
              type="button"
              onClick={handleNext}
              className="min-h-[44px] w-full rounded-xl"
            >
              {currentStep < STEPS.length - 1 ? (
                <>{t('onboarding.next')} <ChevronRight className="h-4 w-4" /></>
              ) : (
                t('onboarding.start')
              )}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
});

/**
 * Reset onboarding (for Settings "다시 보기")
 */
export function resetOnboarding(): void {
  try { localStorage.removeItem(LS_KEY); } catch { /* storage 접근 실패는 무시 */ }
}

/**
 * Check if onboarding is completed
 */
export function isOnboardingCompleted(): boolean {
  try { return localStorage.getItem(LS_KEY) === 'true'; } catch { return true; }
}

export default OnboardingTutorial;
