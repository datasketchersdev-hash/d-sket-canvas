/**
 * PreferencesTab — 테마 / 언어 / 알림 설정 탭
 * Settings.tsx 에서 분리 (#719)
 * AppearanceTab + NotificationsTab 을 하나의 파일로 통합 export
 */

import { useCallback } from 'react';
import {
  Moon,
  Sun,
  Monitor,
  Bell,
  BellOff,
  Globe,
  Languages,
  CheckCircle2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import {
  useSettingsStore,
  useTheme,
  useNotifications,
  useLanguage,
  useSpeechLanguage,
} from '@/store';
import type { Theme, Language, SpeechLanguage } from '@/store';

// ── Static option maps ────────────────────────────────────────────────────────

const themeOptionKeys: { value: Theme; labelKey: string; icon: typeof Sun }[] = [
  { value: 'light',  labelKey: 'appearance.light',  icon: Sun },
  { value: 'dark',   labelKey: 'appearance.dark',   icon: Moon },
  { value: 'system', labelKey: 'appearance.system', icon: Monitor },
];

const languageOptionKeys: { value: Language; labelKey: string; nativeName: string; flag: string }[] = [
  { value: 'en', labelKey: 'language.english',  nativeName: 'English', flag: '🇺🇸' },
  { value: 'ko', labelKey: 'language.korean',   nativeName: '한국어',   flag: '🇰🇷' },
  { value: 'ja', labelKey: 'language.japanese', nativeName: '日本語',   flag: '🇯🇵' },
];

const speechLanguageOptions: { value: SpeechLanguage; label: string; flag: string }[] = [
  { value: 'ko', label: '한국어', flag: '🇰🇷' },
  { value: 'en', label: 'English', flag: '🇺🇸' },
  { value: 'ja', label: '日本語', flag: '🇯🇵' },
];

// ── AppearanceTab ──────────────────────────────────────────────────────────────

export function AppearanceTab() {
  const { t, i18n } = useTranslation('settings');
  const theme = useTheme();
  const language = useLanguage();
  const speechLanguage = useSpeechLanguage();
  const { setTheme, setLanguage, setSpeechLanguage } = useSettingsStore();

  const handleLanguageChange = useCallback(
    (value: Language) => {
      setLanguage(value);
      i18n.changeLanguage(value);
      localStorage.setItem('d-sket-language', value);
    },
    [setLanguage, i18n],
  );

  return (
    <div className="flex flex-col gap-4 sm:gap-6 max-w-2xl">
      {/* Theme Settings */}
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)] mb-4">
          {t('appearance.title')}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">
          {t('appearance.description')}
        </p>

        <div className="flex flex-wrap gap-3">
          {themeOptionKeys.map((option) => {
            const Icon = option.icon;
            return (
              <button
                key={option.value}
                onClick={() => setTheme(option.value)}
                aria-pressed={theme === option.value}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-4 py-3 transition-all',
                  'focus-visible:outline-none',
                  theme === option.value
                    ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[var(--color-button-selected-foreground)]'
                    : 'border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-border-strong)] text-[var(--color-text-primary)]'
                )}
              >
                <Icon className="h-4 w-4" />
                <span className="text-sm font-medium">{t(option.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Language Settings */}
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 dark:bg-primary-900/40">
            <Globe className="h-4 w-4 text-primary-500" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('language.title')}
          </h2>
        </div>
        <p className="text-sm text-[var(--color-text-secondary)] mb-5 ml-11">
          {t('language.description')}
        </p>

        <div className="flex flex-wrap gap-3" data-testid="language-selector">
          {languageOptionKeys.map((option) => (
            <button
              key={option.value}
              data-testid={`language-option-${option.value}`}
              onClick={() => handleLanguageChange(option.value)}
              aria-pressed={language === option.value}
              aria-label={t(option.labelKey)}
              className={cn(
                'flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 sm:px-5 sm:py-3.5 transition-all',
                'focus-visible:outline-none',
                language === option.value
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] shadow-sm'
                  : 'border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface)]'
              )}
            >
              <span className="text-2xl leading-none" role="img" aria-label={option.nativeName}>
                {option.flag}
              </span>
              <div className="text-left">
                <p
                  className={cn(
                    'text-sm font-semibold leading-tight',
                    language === option.value
                      ? 'text-[var(--color-button-selected-foreground)]'
                      : 'text-[var(--color-text-primary)]'
                  )}
                >
                  {t(option.labelKey)}
                </p>
                <p
                  className={cn(
                    'text-xs leading-tight mt-0.5',
                    language === option.value
                      ? 'text-[var(--color-text-secondary)]'
                      : 'text-[var(--color-text-tertiary)]'
                  )}
                >
                  {option.nativeName}
                </p>
              </div>
              {language === option.value && (
                <CheckCircle2 className="h-4 w-4 ml-1 shrink-0 text-[var(--color-button-selected-foreground)]" />
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Speech Recognition Language */}
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 dark:bg-primary-900/40">
            <Languages className="h-4 w-4 text-primary-500" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('speechLanguage.title')}
          </h2>
        </div>
        <p className="text-sm text-[var(--color-text-secondary)] mb-5 ml-11">
          {t('speechLanguage.description')}
        </p>

        <div className="flex flex-wrap gap-3">
          {speechLanguageOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => setSpeechLanguage(option.value)}
              aria-pressed={speechLanguage === option.value}
              className={cn(
                'flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 sm:px-5 sm:py-3.5 transition-all',
                'focus-visible:outline-none',
                speechLanguage === option.value
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] shadow-sm'
                  : 'border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface)]'
              )}
            >
              <span className="text-2xl leading-none" role="img" aria-label={option.label}>
                {option.flag}
              </span>
              <span
                className={cn(
                  'text-sm font-semibold',
                  speechLanguage === option.value
                    ? 'text-[var(--color-button-selected-foreground)]'
                    : 'text-[var(--color-text-primary)]'
                )}
              >
                {option.label}
              </span>
              {speechLanguage === option.value && (
                <CheckCircle2 className="h-4 w-4 ml-1 shrink-0 text-[var(--color-button-selected-foreground)]" />
              )}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ── NotificationsTab ───────────────────────────────────────────────────────────

export function NotificationsTab() {
  const { t } = useTranslation('settings');
  const notifications = useNotifications();
  const { setNotifications } = useSettingsStore();

  return (
    <div className="flex flex-col gap-4 sm:gap-6 max-w-2xl">
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-xl p-4 sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--color-text-primary)] mb-4">
          {t('notifications.title')}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)] mb-4">
          {t('notifications.description')}
        </p>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {notifications ? (
                <Bell className="h-5 w-5 text-[var(--color-text-secondary)]" />
              ) : (
                <BellOff className="h-5 w-5 text-[var(--color-text-secondary)]" />
              )}
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('notifications.pushNotifications')}
                </p>
                <p className="text-xs text-[var(--color-text-tertiary)]">
                  {t('notifications.pushDescription')}
                </p>
              </div>
            </div>
            <button
              role="switch"
              aria-checked={notifications}
              aria-label={t('notifications.pushNotifications')}
              onClick={() => setNotifications(!notifications)}
              className={cn(
                'relative h-6 w-11 rounded-full transition-colors',
                'focus-visible:outline-none',
                notifications ? 'bg-primary-500' : 'bg-[var(--color-border-strong)]'
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform shadow-sm',
                  notifications && 'translate-x-5'
                )}
              />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
