/**
 * @d-sket/shared — FE/BE 공유 타입
 *
 * BE NestJS DTO의 class-validator 데코레이터는 공유하지 않음.
 * plain type union / enum만 포함.
 */

export type { OperationType } from './canvas-types';
export type {
  Operation,
  RawOperation,
  OperationDataByType,
  NodePayload,
  EdgePayload,
  PositionPayload,
  CanvasUpdatePayload,
} from './operation-types';
export { isOperationOfType } from './operation-types';
export {
  CANVAS_EDGE_TYPES,
  CANVAS_NODE_TYPES,
} from './canvas-contract';
export type { CanvasEdgeType, CanvasNodeType } from './canvas-contract';
export { MeetingStatus } from './meeting-types';

// GraphIR — 다이어그램 구조 비교용 중간 표현
export type { GraphIR, GraphIRNode, GraphIREdge, JaccardResult } from './graph-ir';
export { computeIsolatedNodeRatio, jaccard } from './graph-ir';
export { mermaidToGraphIR } from './mermaid-to-graphir';
export type { CanvasInput } from './canvas-to-graphir';
export { canvasToGraphIR } from './canvas-to-graphir';
