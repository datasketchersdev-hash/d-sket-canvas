/**
 * Sentry runtime wrapper (#F10).
 *
 * Sentry는 main.tsx에서 DSN이 있을 때만 lazy import — 번들 사이즈 최적화.
 * 그러나 ErrorBoundary onError 등에서 동기 호출이 필요한 곳도 있어,
 * lazy 로드가 완료되면 인스턴스를 이 모듈에 저장해 외부에서 동기 참조 가능하게 한다.
 *
 * DSN이 없거나 init 전이면 모든 호출은 no-op.
 */

import type * as SentryReact from '@sentry/react';
import { createLogger } from '@/lib/logger';

let sentryInstance: typeof SentryReact | null = null;
const log = createLogger('ReactError');

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : String(error);
}

/**
 * main.tsx의 initSentry가 init 완료 후 호출.
 * 다른 모듈에서 reportError 등을 사용할 수 있게 인스턴스를 보관한다.
 */
export function setSentryInstance(instance: typeof SentryReact): void {
  sentryInstance = instance;
}

/**
 * React ErrorBoundary onError callback용.
 * Sentry가 초기화되어 있으면 captureException, 없으면 no-op.
 * componentStack을 React error info에서 추출해 extra context로 첨부한다.
 */
export function reportReactError(error: unknown, info: { componentStack?: string | null }): void {
  const componentStack = info.componentStack ?? '(unavailable)';
  log.error('React render error captured by ErrorBoundary', {
    message: getErrorMessage(error),
    componentStack,
  });

  if (!sentryInstance) return;
  sentryInstance.captureException(error, {
    extra: {
      componentStack,
    },
  });
}
