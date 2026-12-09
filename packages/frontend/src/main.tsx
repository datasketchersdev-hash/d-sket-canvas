import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ErrorBoundary } from 'react-error-boundary';

import App from './App';
import { queryClient } from './lib/queryClient';
import { captureBetaCouponFromLocation } from './lib/betaCoupon';
import { setSentryInstance, reportReactError } from './lib/sentry';
import './lib/i18n';
import './styles/index.css';

// #112: Sentry dynamic import — 초기 번들에서 제외 (~70KB 절감)
// DSN이 설정된 경우에만 비동기 로드 (non-blocking, fire-and-forget)
async function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  const isLocalHost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (isLocalHost && import.meta.env.VITE_SENTRY_ENABLE_LOCAL !== 'true') {
    return;
  }

  const Sentry = await import('@sentry/react');
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_APP_VERSION ?? 'dev',
    sendDefaultPii: false,
    integrations: (integrations) =>
      integrations.filter(({ name }) => !['Breadcrumbs', 'BrowserSession', 'HttpContext'].includes(name)),
    beforeSend(event) {
      return {
        type: event.type,
        event_id: event.event_id,
        timestamp: event.timestamp,
        platform: event.platform,
        environment: event.environment,
        release: event.release,
        message: 'Unhandled browser error',
        level: 'error',
      };
    },
  });
  // #F10: lib/sentry에 인스턴스 보관 — ErrorBoundary onError 등에서 동기 호출 가능하게 함
  setSentryInstance(Sentry);
}

captureBetaCouponFromLocation();
initSentry(); // 렌더링 블로킹 없이 병렬 실행

// Initialize theme from localStorage or system preference
function initializeTheme() {
  const savedTheme = localStorage.getItem('theme');

  if (savedTheme) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
    }
  } else {
    // Check system preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (prefersDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.classList.add('dark');
    }
  }
}

initializeTheme();

// #961: Global unhandled promise rejection handler
window.addEventListener('unhandledrejection', (event) => {
  console.error('[unhandledrejection]', event.reason);
});

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element');
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary
      // #F10: React tree에서 throw된 에러를 Sentry로 캡처 — DSN 없으면 no-op
      onError={(error, info) => reportReactError(error, { componentStack: info.componentStack })}
      fallbackRender={() => (
        <div style={{ padding: 40, textAlign: 'center' }}>
          Something went wrong. Please refresh.
          <br />
          <button onClick={() => window.location.reload()} style={{ marginTop: 16 }}>Refresh</button>
        </div>
      )}
    >
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </QueryClientProvider>
      </HelmetProvider>
    </ErrorBoundary>
  </StrictMode>
);
