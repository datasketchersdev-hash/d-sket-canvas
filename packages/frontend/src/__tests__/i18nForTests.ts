/**
 * Test-only i18n init (ko locale)
 *
 * 컴포넌트가 i18n key로 추상화돼 있고 test가 한국어 raw 텍스트로 querying하는 경우,
 * test 환경에서도 ko dictionary를 실제로 로드해야 query가 매칭된다.
 *
 * 운영 빌드의 src/lib/i18n.ts는 i18next-browser-languagedetector를 사용해 브라우저
 * 언어 감지하지만 여기서는 ko fixed init만 한다. test별로 vi.mock('react-i18next')를
 * 사용하면 그 mock이 우선이므로 영향 없음.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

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

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    lng: 'ko',
    fallbackLng: 'ko',
    ns: [
      'common',
      'auth',
      'canvas',
      'editor',
      'settings',
      'billing',
      'home',
      'help',
      'landing',
      'meeting',
    ],
    defaultNS: 'common',
    resources: {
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
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
}

export default i18n;
