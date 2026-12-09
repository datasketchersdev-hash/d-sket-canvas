/**
 * NodeTapIndicator — 모바일 노드 탭 후 표시되는 ⋯ 플로팅 버튼
 *
 * ## 동작
 * - 노드를 탭하면 노드 근처에 ⋯ 아이콘이 표시됨
 * - ⋯ 탭 → NodeContextMenu 오픈
 * - 외부 탭 or 2.5초 후 자동 해제
 *
 * MOBILE-UX-002: 노드 탭 즉시 메뉴 팝업 버그 수정 —
 *   이제 탭은 ⋯ 아이콘만 표시, 메뉴는 ⋯ 탭 시에만 열림
 */

import { memo } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';
import { useNodeTapIndicator } from './useNodeTapIndicator';

export interface NodeTapIndicatorProps {
  nodeId: string;
  position: { x: number; y: number };
  /** ⋯ 탭 시 → 이 노드의 컨텍스트 메뉴 오픈 요청 */
  onOpenMenu: (nodeId: string, position: { x: number; y: number }) => void;
  onDismiss: () => void;
}

export const NodeTapIndicator = memo(function NodeTapIndicator({
  nodeId,
  position,
  onOpenMenu,
  onDismiss,
}: NodeTapIndicatorProps) {
  const { btnRef, left, top } = useNodeTapIndicator(position, onDismiss);

  return (
    <button
      ref={btnRef}
      type="button"
      aria-label="노드 메뉴 열기"
      style={{ position: 'fixed', left, top, zIndex: Z_INDEX.floating }}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
      }}
      onTouchStart={(e) => {
        e.stopPropagation();
      }}
      onTouchEnd={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onOpenMenu(nodeId, position);
      }}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onOpenMenu(nodeId, position);
      }}
      className={cn(
        'flex h-11 w-11 items-center justify-center rounded-full',
        'border border-[var(--glass-border)]',
        'bg-[var(--glass-bg-popup)] backdrop-blur-xl',
        'shadow-xl',
        'text-[var(--color-text-primary)]',
        'animate-in fade-in zoom-in-95 duration-150',
        'active:scale-95 transition-transform',
      )}
    >
      <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
    </button>
  );
});

export default NodeTapIndicator;
