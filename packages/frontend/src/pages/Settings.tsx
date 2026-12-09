/**
 * Settings Page
 * 탭 기반 설정 페이지 — 탭 컴포넌트는 components/settings/에서 import
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useTabKeyboard } from '@/hooks/useTabKeyboard';
import { useSearchParams } from 'react-router-dom';
import {
  Settings as SettingsIcon,
  Bell,
  Loader2,
  Sparkles,
  User,
  Palette,
  Gift,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { FeedbackToast } from '@/components/common/FeedbackToast';
import { cn } from '@/lib/utils';
import {
  useSettingsStore,
  useIsSavingSettings,
  useSaveError,
  useSaveSuccess,
  useIsSettingsLoaded,
} from '@/store';
import {
  ProfileTab,
  AISettingsTab,
  AppearanceTab,
  NotificationsTab,
  ReferralTab,
} from '@/components/settings';
import { InviteDashboard } from '@/components/settings/InviteDashboard';

// ---------------------------------------------------------------------------
// Tab configuration
// ---------------------------------------------------------------------------

type SettingsTab = 'profile' | 'ai' | 'appearance' | 'notifications' | 'referral';

const settingsTabs: { id: SettingsTab; labelKey: string; icon: typeof User }[] = [
  { id: 'profile', labelKey: 'tabs.profile', icon: User },
  { id: 'referral', labelKey: 'tabs.referral', icon: Gift },
  { id: 'ai', labelKey: 'tabs.ai', icon: Sparkles },
  { id: 'appearance', labelKey: 'tabs.appearance', icon: Palette },
  { id: 'notifications', labelKey: 'tabs.notifications', icon: Bell },
];

// ---------------------------------------------------------------------------
// Main Settings Component
// ---------------------------------------------------------------------------

export default function Settings() {
  const { t } = useTranslation('settings');
  const [searchParams, setSearchParams] = useSearchParams();
  const isSaving = useIsSavingSettings();
  const saveError = useSaveError();
  const saveSuccess = useSaveSuccess();
  const isLoaded = useIsSettingsLoaded();
  const { saveSettings, clearFeedback } = useSettingsStore();

  const [activeTab, setActiveTab] = useState<SettingsTab>(
    (searchParams.get('tab') as SettingsTab) || 'profile',
  );

  useEffect(() => {
    document.title = `${t('title')} — D-Sket Canvas`;
  }, [t]);

  useEffect(() => {
    return () => { clearFeedback(); };
  }, [clearFeedback]);

  const handleTabChange = useCallback(
    (tab: SettingsTab) => {
      setActiveTab(tab);
      setSearchParams({ tab });
    },
    [setSearchParams],
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFeedbackDismissed, setIsFeedbackDismissed] = useState(false);
  // useRef guard: React state updates are batched/async, so useState alone can't
  // prevent a second call slipping through before the first re-render completes.
  const savingRef = useRef(false);

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSubmitting(true);
    setIsFeedbackDismissed(false);
    try {
      await saveSettings();
    } finally {
      savingRef.current = false;
      setIsSubmitting(false);
    }
  }, [saveSettings]);

  // #546: 탭 키보드 내비게이션 → useTabKeyboard 공통 훅으로 추출
  const { tabRefs, handleKeyDown: handleTabKeyDown } = useTabKeyboard({
    tabs: settingsTabs,
    activeTab,
    onTabChange: handleTabChange,
  });

  if (!isLoaded) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
      </div>
    );
  }

  const showSaveButton = activeTab !== 'profile';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
            <SettingsIcon className="h-5 w-5 text-primary-500" />
          </div>
          <h1 className="text-3xl font-bold text-[var(--color-text-primary)]">
            {t('title')}
          </h1>
        </div>
        <p className="mt-2 text-[var(--color-text-secondary)]">
          {t('subtitle')}
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-6 border-b border-[var(--color-border)]">
        <nav
          role="tablist"
          aria-label={t('title')}
          className="flex gap-1 overflow-x-auto scrollbar-none"
        >
          {settingsTabs.map((tab, index) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => { tabRefs.current[index] = el; }}
                id={`settings-tab-${tab.id}`}
                role="tab"
                aria-selected={isActive}
                aria-controls={`settings-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => handleTabChange(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={cn(
                  'flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors rounded-t',
                  'focus-visible:outline-none',
                  isActive
                    ? 'border-[var(--color-button-selected-border)] text-[var(--color-button-selected-foreground)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:border-[var(--color-border)] hover:text-[var(--color-text-primary)]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t(tab.labelKey)}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab content */}
      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        tabIndex={0}
        className="focus-visible:outline-none"
      >
        {activeTab === 'profile' && (
          <>
            <ProfileTab />
            <InviteDashboard />
          </>
        )}
        {activeTab === 'ai' && <AISettingsTab />}
        {activeTab === 'appearance' && <AppearanceTab />}
        {activeTab === 'notifications' && <NotificationsTab />}
        {activeTab === 'referral' && <ReferralTab />}
      </div>

      {/* Toast + Save */}
      {showSaveButton && (
        <div className="max-w-2xl mt-6">
          {!isFeedbackDismissed && (
            <FeedbackToast
              success={saveSuccess}
              error={saveError}
              successMessage={t('savedSuccess')}
              onDismiss={() => setIsFeedbackDismissed(true)}
              className="mb-4"
            />
          )}
          <div className="flex justify-end pt-4">
            <Button
              variant="primary"
              size="lg"
              onClick={handleSave}
              isLoading={isSaving || isSubmitting}
              disabled={isSaving || isSubmitting}
            >
              {t('saveChanges')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
