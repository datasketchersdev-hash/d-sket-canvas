/**
 * i18n Configuration
 * Internationalization setup using react-i18next
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Korean locale files
import koCommon from '@/locales/ko/common.json';
import koAuth from '@/locales/ko/auth.json';
import koCanvas from '@/locales/ko/canvas.json';
import koEditor from '@/locales/ko/editor.json';
import koSettings from '@/locales/ko/settings.json';
import koBilling from '@/locales/ko/billing.json';
import koHome from '@/locales/ko/home.json';
import koHelp from '@/locales/ko/help.json';
import koLanding from '@/locales/ko/landing.json';
import koMeeting from '@/locales/ko/meeting.json';

// English locale files
import enCommon from '@/locales/en/common.json';
import enAuth from '@/locales/en/auth.json';
import enCanvas from '@/locales/en/canvas.json';
import enEditor from '@/locales/en/editor.json';
import enSettings from '@/locales/en/settings.json';
import enBilling from '@/locales/en/billing.json';
import enHome from '@/locales/en/home.json';
import enHelp from '@/locales/en/help.json';
import enLanding from '@/locales/en/landing.json';
import enMeeting from '@/locales/en/meeting.json';

// Japanese locale files
import jaCommon from '@/locales/ja/common.json';
import jaAuth from '@/locales/ja/auth.json';
import jaCanvas from '@/locales/ja/canvas.json';
import jaEditor from '@/locales/ja/editor.json';
import jaSettings from '@/locales/ja/settings.json';
import jaBilling from '@/locales/ja/billing.json';
import jaHome from '@/locales/ja/home.json';
import jaHelp from '@/locales/ja/help.json';
import jaLanding from '@/locales/ja/landing.json';
import jaMeeting from '@/locales/ja/meeting.json';

const resources = {
  ko: {
    common: koCommon,
    auth: koAuth,
    canvas: koCanvas,
    editor: koEditor,
    settings: koSettings,
    billing: koBilling,
    home: koHome,
    help: koHelp,
    landing: koLanding,
    meeting: koMeeting,
  },
  en: {
    common: enCommon,
    auth: enAuth,
    canvas: enCanvas,
    editor: enEditor,
    settings: enSettings,
    billing: enBilling,
    home: enHome,
    help: enHelp,
    landing: enLanding,
    meeting: enMeeting,
  },
  ja: {
    common: jaCommon,
    auth: jaAuth,
    canvas: jaCanvas,
    editor: jaEditor,
    settings: jaSettings,
    billing: jaBilling,
    home: jaHome,
    help: jaHelp,
    landing: jaLanding,
    meeting: jaMeeting,
  },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    defaultNS: 'common',
    ns: ['common', 'auth', 'canvas', 'editor', 'settings', 'billing', 'home', 'help', 'landing', 'meeting'],

    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'd-sket-language',
      caches: ['localStorage'],
    },

    interpolation: {
      escapeValue: false, // React already escapes
    },

    react: {
      useSuspense: false,
    },
  });

/**
 * Sync i18n language with settings store on init.
 * Called after both i18n and store are initialized.
 */
export function syncLanguageWithStore(): void {
  try {
    const stored = localStorage.getItem('d-sket-settings');
    if (stored) {
      const parsed = JSON.parse(stored) as { state?: { settings?: { language?: string } } };
      const lang = parsed?.state?.settings?.language;
      // #888: zh 제거 — 번역 파일 없음
      if (lang && ['ko', 'en', 'ja'].includes(lang)) {
        i18n.changeLanguage(lang);
      }
    }
  } catch {
    // Ignore parse errors
  }
}

// Auto-sync on import
syncLanguageWithStore();

export default i18n;
