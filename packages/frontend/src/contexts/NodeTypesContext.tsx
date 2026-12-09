/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * NodeTypesContext — #917 (OSS-002)
 *
 * 캔버스 노드 타입 레지스트리(nodeTypes, defaultNodeConfig)를 Context로 제공하여
 * 각 소비 컴포넌트가 @/components/canvas/nodes를 직접 import하지 않도록 분리.
 *
 * 구조:
 *   NodeTypesProvider  — 컴포지션 루트(Editor, SharedCanvasViewer)가 값 주입
 *   useNodeTypes()     — 자식 컴포넌트/훅이 값 소비
 *
 * 이 파일은 React 컴포넌트 구현에 의존하지 않으므로
 * 향후 @d-sket/canvas-types 패키지 분리 시 인터페이스 계층으로 활용 가능.
 */

import { createContext, useContext, type ReactNode } from 'react';
import type { NodeTypes } from '@xyflow/react';
import type { CanvasNodeType } from '@/types';

// ── 타입 정의 ─────────────────────────────────────────────────────────────────

/** 개별 노드 타입의 기본 생성 설정 */
export interface NodeConfig {
  width: number;
  height: number;
  data: { type: CanvasNodeType; [key: string]: unknown };
}

/** 모든 노드 타입에 대한 기본 생성 설정 맵 */
export type DefaultNodeConfig = Record<CanvasNodeType, NodeConfig>;

/** Context가 제공하는 값의 인터페이스 */
export interface NodeTypesContextValue {
  /** React Flow에 전달할 nodeType → 컴포넌트 맵 */
  nodeTypes: NodeTypes;
  /** 노드 생성 시 사용하는 기본 크기/데이터 설정 */
  defaultNodeConfig: DefaultNodeConfig;
}

// ── Context ───────────────────────────────────────────────────────────────────

const NodeTypesContext = createContext<NodeTypesContextValue | null>(null);

// ── Provider ──────────────────────────────────────────────────────────────────

interface NodeTypesProviderProps {
  children: ReactNode;
  value: NodeTypesContextValue;
}

/**
 * NodeTypesProvider
 *
 * 컴포지션 루트(Editor, SharedCanvasViewer)에서 실제 nodeTypes/defaultNodeConfig를
 * 주입한다. value는 모듈 수준 상수로 전달하여 재렌더링마다 새 객체가 만들어지는
 * 것을 방지한다.
 *
 * @example
 * ```tsx
 * import { nodeTypes, defaultNodeConfig } from '@/components/canvas/nodes';
 * const CTX_VALUE = { nodeTypes, defaultNodeConfig };
 *
 * function Editor() {
 *   return (
 *     <NodeTypesProvider value={CTX_VALUE}>
 *       {children}
 *     </NodeTypesProvider>
 *   );
 * }
 * ```
 */
export function NodeTypesProvider({ children, value }: NodeTypesProviderProps) {
  return <NodeTypesContext.Provider value={value}>{children}</NodeTypesContext.Provider>;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

/**
 * useNodeTypes
 *
 * NodeTypesProvider 하위 컴포넌트에서 nodeTypes / defaultNodeConfig를 꺼낸다.
 *
 * @throws NodeTypesProvider 외부에서 호출 시 Error
 */
export function useNodeTypes(): NodeTypesContextValue {
  const ctx = useContext(NodeTypesContext);
  if (!ctx) {
    throw new Error('useNodeTypes must be used within a NodeTypesProvider');
  }
  return ctx;
}
