/**
 * Canvas node type — must stay in sync across FE and BE.
 * Source of truth for packages/frontend/src/types/canvas.ts and
 * packages/backend/src/modules/canvas/dto/node.dto.ts
 *
 * **Frontend-only 확장**: `'draw'`는 클라이언트 측 자유 드로잉 노드라
 * 공유 타입에 포함하지 않는다. (packages/frontend/src/types/canvas.ts 참조)
 * 영속화는 노드 data의 paths 직렬화로 처리되며 backend는 generic 노드로 저장.
 */
export type CanvasNodeType =
  | 'text'
  | 'file'
  | 'link'
  | 'group'
  | 'sticky'
  | 'embed'
  | 'markdown'
  | 'erd-entity'
  | 'flowchart-decision'
  | 'flowchart-start'
  | 'flowchart-end'
  | 'flowchart-process'
  | 'mindmap-root'
  | 'mindmap-branch'
  | 'mindmap-leaf'
  | 'sequence-participant'
  | 'org-profile'
  | 'timeline-event'
  | 'timeline-milestone';

/**
 * Canvas operation type — WebSocket event names shared between FE collaboration
 * layer and BE gateway.
 */
export type OperationType =
  | 'node:create'
  | 'node:update'
  | 'node:delete'
  | 'node:move'
  | 'edge:create'
  | 'edge:update'
  | 'edge:delete'
  | 'canvas:update';
