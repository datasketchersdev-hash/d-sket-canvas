// =============================================================================
// @d-sket/design-system — Public API
// =============================================================================
// 외부에서는 이 진입점만 통해 사용.
//
//   import { Button, Dialog, cn } from '@d-sket/design-system';
//
// 깊은 경로(`@d-sket/design-system/components/Button`)도 가능하지만 가급적
// 이 진입점 사용 권장.
// =============================================================================

// 프리미티브 컴포넌트
export * from './components';

// 유틸
export { cn } from './utils/cn';

// 훅
export {
  useSwipeDismiss,
  DISMISS_THRESHOLD_PX,
  DISMISS_THRESHOLD_RATIO,
  VELOCITY_THRESHOLD_PX_MS,
  type UseSwipeDismissOptions,
} from './hooks/useSwipeDismiss';

// Tailwind preset (별도 entry: '@d-sket/design-system/tailwind-preset')
// 글로벌 스타일은 CSS import로 직접: '@d-sket/design-system/styles/globals.css'
