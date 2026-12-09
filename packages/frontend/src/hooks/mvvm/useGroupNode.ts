/**
 * useGroupNode — #1225 MVVM ViewModel
 *
 * GroupNode 컴포넌트의 비즈니스 로직:
 * - isEditing / label 상태
 * - data.label 동기화 (useEffect)
 * - input 포커스 (useEffect)
 * - handleDoubleClick / handleDoubleTap / handleBlur / handleResizeEnd / handleKeyDown
 * - colors 파생 (getGroupColorClasses)
 */

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type MouseEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { type OnResizeEnd } from '@xyflow/react';
import type { CanvasNodeData } from '@/types';
import { useCanvasStore } from '@/store/canvasStore';
import { getGroupColorClasses } from '@/lib/node-colors';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';

export interface UseGroupNodeResult {
  isEditing: boolean;
  label: string;
  setLabel: (value: string) => void;
  inputRef: RefObject<HTMLInputElement>;
  colors: ReturnType<typeof getGroupColorClasses>;
  handleDoubleClick: (e: MouseEvent) => void;
  handleDoubleTap: ReturnType<typeof useTouchDoubleTap>;
  handleBlur: () => void;
  handleResizeEnd: OnResizeEnd;
  handleKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}

export function useGroupNode(
  id: string,
  data: CanvasNodeData,
): UseGroupNodeResult {
  const [isEditing, setIsEditing] = useState(false);
  const [label, setLabel] = useState(data.label ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const { updateNode } = useCanvasStore();

  const colors = getGroupColorClasses(data.color);

  useEffect(() => {
    setLabel(data.label ?? '');
  }, [data.label]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleDoubleClick = useCallback(
    (e: MouseEvent) => {
      // Only edit label on double-click on the label area
      const target = e.target as HTMLElement;
      if (target.closest('.group-label') && !data.locked) {
        setIsEditing(true);
      }
    },
    [data.locked],
  );

  const doubleTapCallback = useCallback(
    () => { if (!data.locked) setIsEditing(true); },
    [data.locked],
  );
  const handleDoubleTap = useTouchDoubleTap(doubleTapCallback);

  const handleBlur = useCallback(() => {
    setIsEditing(false);
    if (label !== data.label) {
      updateNode(id, { data: { ...data, label } });
    }
  }, [id, data, label, updateNode]);

  /**
   * FE-GROUP-001 G3: 그룹 리사이즈 완료 시 자식 노드 bounds 재계산
   *
   * 자식 노드가 새로운 그룹 크기 밖에 있으면 안쪽으로 클램프합니다.
   */
  const handleResizeEnd: OnResizeEnd = useCallback(
    (_event, params) => {
      const PADDING = 16;
      const LABEL_HEIGHT = 24; // 그룹 라벨 높이 (-top-3 위치)

      const { nodes } = useCanvasStore.getState();
      const childNodes = nodes.filter((n) => n.parentId === id);
      if (childNodes.length === 0) return;

      const updates: Array<{ id: string; position: { x: number; y: number } }> = [];

      childNodes.forEach((child) => {
        const childW = (child.measured?.width ?? (child.data?.width as number | undefined) ?? 200);
        const childH = (child.measured?.height ?? (child.data?.height as number | undefined) ?? 100);

        const minX = PADDING;
        const minY = PADDING + LABEL_HEIGHT;
        const maxX = Math.max(minX, params.width - childW - PADDING);
        const maxY = Math.max(minY, params.height - childH - PADDING);

        const clampedX = Math.max(minX, Math.min(child.position.x, maxX));
        const clampedY = Math.max(minY, Math.min(child.position.y, maxY));

        if (clampedX !== child.position.x || clampedY !== child.position.y) {
          updates.push({ id: child.id, position: { x: clampedX, y: clampedY } });
        }
      });

      updates.forEach(({ id: childId, position }) => {
        updateNode(childId, { position });
      });
    },
    [id, updateNode],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        setIsEditing(false);
        setLabel(data.label ?? '');
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleBlur();
      }
      e.stopPropagation();
    },
    [data.label, handleBlur],
  );

  return {
    isEditing,
    label,
    setLabel,
    inputRef,
    colors,
    handleDoubleClick,
    handleDoubleTap,
    handleBlur,
    handleResizeEnd,
    handleKeyDown,
  };
}
