/**
 * useSupportWidget — Tawk.to 고객지원 위젯 연동
 *
 * #909: /api/v1/support/config 엔드포인트에서 위젯 설정을 조회하고
 * enabled: true인 경우 Tawk.to 스크립트를 동적으로 삽입합니다.
 *
 * - 중복 삽입 방지 (스크립트 id로 체크)
 * - 스크립트 삽입 실패 시 앱 크래시 없도록 try-catch 처리
 * - 인증 불필요 (공개 엔드포인트)
 */

import { useEffect } from 'react';
import { getSupportConfig } from '@/lib/api/support';
import { logger } from '@/lib/logger';

const TAWK_SCRIPT_ID = 'tawk-to-widget-script';

/**
 * Tawk.to 스크립트를 동적으로 삽입합니다.
 * 이미 삽입되어 있으면 중복 삽입하지 않습니다.
 */
function injectTawkScript(propertyId: string, widgetId: string): void {
  if (document.getElementById(TAWK_SCRIPT_ID)) {
    // 이미 삽입된 경우 중복 삽입 방지
    return;
  }

  try {
    // Tawk.to 공식 삽입 패턴
    window.Tawk_API = window.Tawk_API || {};
    window.Tawk_LoadStart = new Date();

    const s1 = document.createElement('script');
    const s0 = document.getElementsByTagName('script')[0];

    s1.id = TAWK_SCRIPT_ID;
    s1.async = true;
    s1.src = `https://embed.tawk.to/${propertyId}/${widgetId}`;
    s1.setAttribute('crossorigin', '*');

    if (s0 && s0.parentNode) {
      s0.parentNode.insertBefore(s1, s0);
    } else {
      document.head.appendChild(s1);
    }
  } catch (err) {
    logger.warn('[SupportWidget] Tawk.to 스크립트 삽입 실패:', err);
  }
}

/**
 * App 레벨에서 호출하는 훅.
 * 마운트 시 support config를 조회하고 enabled: true이면 위젯을 삽입합니다.
 *
 * @example
 * function App() {
 *   useSupportWidget();
 *   return <Routes />;
 * }
 */
export function useSupportWidget(): void {
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const config = await getSupportConfig();

        if (cancelled) return;

        if (!config.enabled) {
          return;
        }

        injectTawkScript(config.propertyId, config.widgetId);
      } catch (err) {
        if (cancelled) return;
        // 위젯 로드 실패는 앱 동작에 영향을 주지 않아야 합니다.
        logger.warn('[SupportWidget] support config 조회 실패:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  // 마운트 시 1회만 실행
   
  }, []);
}
