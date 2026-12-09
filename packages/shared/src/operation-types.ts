/**
 * Operation discriminated union — BE/FE 실시간 협업 프로토콜의 핵심.
 *
 * 기존엔 `Operation.data: unknown`이라 호출처마다 캐스트가 필요했고 BE/FE wire
 * format 차이도 가렸다. type 디스크리미네이터를 살려 컴파일 시점 narrowing을
 * 가능하게 한다.
 *
 * BE는 runtime guard(isCanvasNode 등)를 유지해 정점에서 한 번 더 검사하고,
 * 본 타입은 컴파일 narrowing 보조 수단으로 쓴다.
 *
 * EPIC #1316.
 */

import type { OperationType } from './canvas-types';

/**
 * 노드/엣지 페이로드는 wire format이 BE의 JSON Canvas flat shape
 * (x/y top-level)이라 본 union은 의도적으로 느슨한 Record로 둔다.
 * FE/BE 각자 자기 패키지의 구체 타입(CanvasNode, CanvasEdge)으로 narrow 가능.
 */
export interface NodePayload {
  id: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  [key: string]: unknown;
}

export interface EdgePayload {
  id: string;
  fromNode: string;
  toNode: string;
  [key: string]: unknown;
}

export interface PositionPayload {
  x: number;
  y: number;
}

export interface CanvasUpdatePayload {
  name?: string;
  description?: string;
  viewport?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * 각 OperationType별 data 페이로드 매핑.
 * 새 OperationType 추가 시 본 인터페이스를 함께 갱신해야 컴파일 에러로 잡힘.
 */
export interface OperationDataByType {
  'node:create': NodePayload;
  'node:update': Partial<NodePayload>;
  'node:delete': null;
  'node:move': PositionPayload;
  'edge:create': EdgePayload;
  'edge:update': Partial<EdgePayload>;
  'edge:delete': null;
  'canvas:update': CanvasUpdatePayload;
}

/**
 * Discriminated union — `type` 키로 narrowing.
 *
 * 예:
 * ```ts
 * function apply(op: Operation) {
 *   switch (op.type) {
 *     case 'node:move':
 *       // op.data: PositionPayload
 *       moveNode(op.target, op.data.x, op.data.y);
 *       break;
 *     case 'node:delete':
 *       // op.data: null
 *       deleteNode(op.target);
 *       break;
 *   }
 * }
 * ```
 */
export type Operation = {
  [K in OperationType]: {
    id: string;
    type: K;
    /** 대상 element ID (node/edge). canvas:update는 canvas id */
    target: string;
    data: OperationDataByType[K];
    userId: string;
    timestamp: number;
    version: number;
    versionNonce?: number;
  };
}[OperationType];

/**
 * 좁히기 전 raw operation — wire에서 도착해 type 검증을 안 거친 단계 표현용.
 */
export interface RawOperation {
  id: string;
  type: OperationType;
  target: string;
  data: unknown;
  userId: string;
  timestamp: number;
  version: number;
  versionNonce?: number;
}

/**
 * `Operation`이 특정 type인지 좁히는 type guard.
 * data validation은 호출처에서 별도 (BE는 isCanvasNode 등 사용).
 */
export function isOperationOfType<T extends OperationType>(
  op: { type: OperationType },
  type: T,
): op is Operation & { type: T } {
  return op.type === type;
}
