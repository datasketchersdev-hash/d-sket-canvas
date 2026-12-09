import { useCallback, useRef } from 'react';
import type { Node, NodePositionChange, OnNodesChange } from '@xyflow/react';
import type { MouseEvent } from 'react';
import { useSnapGuide } from './useSnapGuide';
import type { GuideLine } from './useSnapGuide';
import { useHistoryStore } from '@/store/historyStore';
import { useAuthStore } from '@/store/authStore';

interface GroupDragState {
  groupId: string;
  startPos: { x: number; y: number };
  children: { id: string; startPos: { x: number; y: number } }[];
}

export interface UseNodeDragHandlingReturn {
  snapGuides: GuideLine[];
  onNodeDragStart: (evt: MouseEvent, node: Node) => void;
  onNodeDrag: (evt: MouseEvent, node: Node) => void;
  onNodeDragStop: (evt: MouseEvent, node: Node) => void;
}

export function useNodeDragHandling(
  nodes: Node[],
  onNodesChange: OnNodesChange,
): UseNodeDragHandlingReturn {
  // Smart Guide: 노드 드래그 시 스냅 가이드
  const {
    guides: snapGuides,
    onDragStart: onSnapDragStart,
    onDrag: onSnapDrag,
    onDragStop: onSnapDragStop,
  } = useSnapGuide(nodes);

  // FE-GROUP-001: 그룹 드래그 시 자식 노드 함께 이동
  // parentId 미사용 상태에서 bounds 기반으로 자식 추적
  const groupDragRef = useRef<GroupDragState | null>(null);

  // #54: 최소 이동 거리 필터링 — hover에 의한 미세 떨림 방지
  const MIN_DRAG_DISTANCE = 1; // px
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const onNodeDragStart = useCallback(
    (evt: MouseEvent, node: Node) => {
      onSnapDragStart(evt, node);
      dragStartPosRef.current = { x: node.position.x, y: node.position.y };

      if (node.type !== 'group') return;
      const gx = node.position.x;
      const gy = node.position.y;
      const gw = node.width ?? 300;
      const gh = node.height ?? 200;
      const children = nodes
        .filter((n) => {
          if (n.id === node.id || n.type === 'group') return false;
          const nx = n.position.x;
          const ny = n.position.y;
          return nx >= gx && ny >= gy && nx < gx + gw && ny < gy + gh;
        })
        .map((n) => ({ id: n.id, startPos: { x: n.position.x, y: n.position.y } }));
      groupDragRef.current = {
        groupId: node.id,
        startPos: { x: gx, y: gy },
        children,
      };
    },
    [nodes, onSnapDragStart],
  );

  const onNodeDrag = useCallback(
    (evt: MouseEvent, node: Node) => {
      // Smart Guide snap
      const snapPos = onSnapDrag(evt, node);
      if (snapPos) {
        const changes: NodePositionChange[] = [
          {
            type: 'position',
            id: node.id,
            position: snapPos,
            dragging: true,
          },
        ];
        onNodesChange(changes);
      }

      // Group drag logic
      if (node.type !== 'group' || !groupDragRef.current) return;
      if (groupDragRef.current.groupId !== node.id) return;
      const effectivePos = snapPos ?? node.position;
      const { startPos, children } = groupDragRef.current;
      const dx = effectivePos.x - startPos.x;
      const dy = effectivePos.y - startPos.y;
      if (children.length === 0) return;
      const childChanges: NodePositionChange[] = children.map((child) => ({
        type: 'position',
        id: child.id,
        position: {
          x: child.startPos.x + dx,
          y: child.startPos.y + dy,
        },
        dragging: true,
      }));
      onNodesChange(childChanges);
    },
    [onNodesChange, onSnapDrag],
  );

  const onNodeDragStop = useCallback(
    (_evt: MouseEvent, node: Node) => {
      onSnapDragStop();

      // #54: 최소 이동 거리 미달 시 원래 위치로 복원 (hover 떨림 방지)
      const startPos = dragStartPosRef.current;
      if (startPos) {
        const dx = Math.abs(node.position.x - startPos.x);
        const dy = Math.abs(node.position.y - startPos.y);
        if (dx < MIN_DRAG_DISTANCE && dy < MIN_DRAG_DISTANCE) {
          // 미세 이동 — 원래 위치로 복원
          const revertChange: NodePositionChange[] = [{
            type: 'position',
            id: node.id,
            position: startPos,
            dragging: false,
          }];
          onNodesChange(revertChange);
          dragStartPosRef.current = null;
          groupDragRef.current = null;
          return;
        }
        dragStartPosRef.current = null;
      }

      if (node.type === 'group' && groupDragRef.current) {
        // 드래그 종료 시 자식 노드 위치 확정 (dragging: false)
        const { children, startPos: groupStartPos } = groupDragRef.current;
        const dx = node.position.x - groupStartPos.x;
        const dy = node.position.y - groupStartPos.y;
        if (children.length > 0) {
          const changes: NodePositionChange[] = children.map((child) => ({
            type: 'position',
            id: child.id,
            position: {
              x: child.startPos.x + dx,
              y: child.startPos.y + dy,
            },
            dragging: false,
          }));
          onNodesChange(changes);
        }
        groupDragRef.current = null;
      }

      // #55: 드래그 완료 시 히스토리에 위치 변경 기록 (undo 가능하도록)
      if (startPos) {
        const historyStore = useHistoryStore.getState();
        const authStore = useAuthStore.getState();
        const newVersion = historyStore.incrementVersion();

        // #184: Use 'node:move' (stores only position) so applyHistoryEntry
        // restores position without clobbering other node properties
        historyStore.pushHistory({
          type: 'node:move',
          userId: authStore.user?.id || 'anonymous',
          userName: authStore.user?.name || 'Anonymous',
          description: 'Moved node',
          data: {
            before: { id: node.id, position: startPos },
            after: { id: node.id, position: node.position },
            affectedIds: [node.id],
          },
          canvasVersion: newVersion,
        });
      }
    },
    [onNodesChange, onSnapDragStop],
  );

  return {
    snapGuides,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
  };
}
