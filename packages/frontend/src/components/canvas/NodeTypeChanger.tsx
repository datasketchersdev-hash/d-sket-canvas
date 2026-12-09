/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * NodeTypeChanger — #1228 MVVM View
 *
 * View 전용: useNodeTypeChanger ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(카테고리 파생, 더보기 상태, handleSelect) 없음.
 */

import { useRef, useMemo } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';

import type { CanvasNodeType } from '@/types/canvas';
import { cn } from '@/lib/utils';
import {
  useNodeTypeChanger,
  type NodeTypeChangerItem,
} from '@/hooks/useNodeTypeChanger';

// ── 컴포넌트 Props ────────────────────────────────────────────────────────────

interface NodeTypeChangerProps {
  /** 선택된 노드 ID 목록 */
  selectedNodeIds: string[];
  /** 선택된 노드들의 대표 타입 (첫 번째 노드 기준) */
  currentType: CanvasNodeType | undefined;
  /** 타입 변경 콜백 */
  onChangeType: (nodeIds: string[], newType: CanvasNodeType) => void;
  /** 플로팅 툴바 위치 (flow 좌표계 → screen 좌표계 변환 후 픽셀) */
  screenPosition: { x: number; y: number };
}

// ── 메인 컴포넌트 ─────────────────────────────────────────────────────────────

/**
 * NodeTypeChanger — 노드 선택 시 상단에 표시되는 플로팅 타입 변경 툴바
 *
 * 현재 타입과 같은 카테고리의 노드 타입을 우선 표시하며,
 * "더보기" 버튼으로 전체 타입을 펼칠 수 있습니다.
 * 데스크탑 전용 (sm:hidden 처리).
 */
export function NodeTypeChanger({
  selectedNodeIds,
  currentType,
  onChangeType,
  screenPosition,
}: NodeTypeChangerProps) {
  const { t } = useTranslation('canvas');
  const toolbarRef = useRef<HTMLDivElement>(null);

  const vm = useNodeTypeChanger({ currentType, selectedNodeIds, onChangeType });

  // 화면 밖으로 나가지 않도록 위치 보정 (기본 오프셋: 위쪽 8px)
  const style: React.CSSProperties = {
    position: 'fixed',
    left: screenPosition.x,
    top: screenPosition.y,
    transform: 'translate(-50%, -100%)',
    zIndex: 1000,
  };

  return (
    // 데스크탑 전용: hidden sm:flex
    <div
      ref={toolbarRef}
      style={style}
      className="hidden sm:flex flex-col items-center gap-1 pointer-events-auto"
      // 클릭 이벤트가 ReactFlow 캔버스로 전파되지 않도록
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* 타입 버튼 그룹 */}
      <div className="flex items-center gap-0.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-1.5 py-1 shadow-lg">
        {vm.displayedTypes.map((meta: NodeTypeChangerItem) => {
          const isActive = meta.type === currentType;
          const label = t(`nodePalette.types.${meta.type}.label`, { defaultValue: meta.label });
          const Icon = meta.icon;
          return (
            <button
              key={meta.type}
              onClick={() => vm.handleSelect(meta.type)}
              title={label}
              className={[
                'flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium transition-colors',
                isActive
                  ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]',
              ].join(' ')}
            >
              <Icon className={cn('h-3.5 w-3.5', meta.iconClassName)} />
              <span className="leading-none">{label}</span>
            </button>
          );
        })}

        {/* 구분선 */}
        <div className="mx-1 h-6 w-px bg-[var(--color-border)]" />

        {/* 더보기 / 접기 버튼 */}
        <button
          onClick={vm.toggleShowAll}
          title={vm.showAll ? t('nodeTypeChanger.showLess') : t('nodeTypeChanger.showMore')}
          className="flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          {vm.showAll ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span className="leading-none">{vm.showAll ? t('nodeTypeChanger.showLess') : t('nodeTypeChanger.showMore')}</span>
        </button>

        {/* #74: AI 채팅 버튼 — 선택 노드 기준으로 AI 대화 */}
        <div className="mx-1 h-6 w-px bg-[var(--color-border)]" />
        <button
          onClick={vm.openChat}
          title={t('nodeTypeChanger.aiAssistant')}
          className="flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium text-purple-500 hover:bg-purple-50 dark:hover:bg-purple-900/30 transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="leading-none">AI</span>
        </button>
      </div>

      {/* 말풍선 꼬리 */}
      <div className="h-2 w-2 rotate-45 border-b border-r border-[var(--color-border)] bg-[var(--color-surface)]" />
    </div>
  );
}

// ── 위치 계산 훅 ──────────────────────────────────────────────────────────────

interface BoundsResult {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  topY: number;
}

/**
 * 선택된 노드들의 바운딩 박스를 계산하고,
 * 플로팅 툴바를 표시할 screen 좌표를 반환하는 훅.
 *
 * @param selectedNodes - React Flow 노드 배열 (선택된 것만)
 * @param toolbarOffsetPx - 상단 여백 (기본 8px)
 */
export function useNodeTypeChangerPosition(
  selectedNodes: Array<{ position: { x: number; y: number }; width?: number; height?: number }>,
  toolbarOffsetPx = 8
): { bounds: BoundsResult | null; screenPosition: { x: number; y: number } | null } {
  const { flowToScreenPosition } = useReactFlow();

  const bounds = useMemo<BoundsResult | null>(() => {
    if (selectedNodes.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const node of selectedNodes) {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + (node.width ?? 200));
      maxY = Math.max(maxY, node.position.y + (node.height ?? 80));
    }
    return {
      minX, minY, maxX, maxY,
      centerX: (minX + maxX) / 2,
      topY: minY,
    };
  }, [selectedNodes]);

  const screenPosition = useMemo(() => {
    if (!bounds) return null;
    const screen = flowToScreenPosition({ x: bounds.centerX, y: bounds.topY });
    return { x: screen.x, y: screen.y - toolbarOffsetPx };
  }, [bounds, flowToScreenPosition, toolbarOffsetPx]);

  return { bounds, screenPosition };
}
