/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * TreeContext (View / Provider 계층)
 *
 * 트리 콜백 컨텍스트의 인터페이스/Context/소비자 훅은
 * #1273 에서 src/hooks/useTreeContext.ts ViewModel 로 추출.
 * 본 파일은 TreeProvider JSX 컴포넌트 + backward-compat re-export 만 담당.
 */

import type { ReactNode } from 'react';

import { TreeContext, type TreeContextValue } from '@/hooks/useTreeContext';

export type { TreeContextValue } from '@/hooks/useTreeContext';
export { useTreeContext } from '@/hooks/useTreeContext';

export interface TreeProviderProps {
  value: TreeContextValue;
  children: ReactNode;
}

export function TreeProvider({ value, children }: TreeProviderProps) {
  return <TreeContext.Provider value={value}>{children}</TreeContext.Provider>;
}
