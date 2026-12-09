/**
 * MobileNodeBar v3 — 하단 노드 추가 바 (1줄 좌우 스크롤)
 * MOBILE-UX-001-v2 / #351 아이콘 전용 + 롱프레스 툴팁
 *
 * ## 레이아웃
 *   [↩Undo][↪Redo][👆Select] │ [Text][스티키][파일][링크][그룹][Embed][MD]
 *                              │ [Flowchart▲][Mindmap▲][ERD▲][기타▲]  →
 *
 *   좌측 고정: Undo / Redo / Select 토글 + 구분선
 *   우측 스크롤: 개별 노드 + 카테고리 버튼(▲) — overflow-x-auto snap-x
 *   우측 끝 fade gradient: 스크롤 힌트
 *
 * ## 툴팁 (#351)
 *   데스크탑: 호버 시 Radix Tooltip 표시
 *   모바일: 롱프레스(500ms) 시 툴팁 표시 + stopPropagation으로 캔버스 충돌 방지
 *
 * ## 카테고리 팝업
 *   카테고리(▲) 탭 → 버튼 위에 세로 팝업 (createPortal)
 *   spring 애니메이션: CSS cubic-bezier(0.34, 1.56, 0.64, 1)
 *
 * ## 조건
 *   iOS safe-area-inset-bottom 대응
 */

import { memo, useState, useEffect, useRef, useCallback } from 'react';
// Note: useState/useEffect/useRef/useCallback retained for NodeTooltipBtn and CategoryPopup sub-components
import { useMobileNodeBarVM } from '@/hooks/mvvm/useMobileNodeBarVM';
import { createPortal } from 'react-dom';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  Undo2,
  Redo2,
  MousePointer2,
  Hand,
  ChevronUp,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';
import { CanvasIconBtn } from './CanvasIconBtn';
import { type ToolMode } from '@/hooks/useCanvasGestures';
import { useLongPress } from '@/hooks/useLongPress';
import type { CanvasNodeType } from '@/types';
import { NODE_TYPE_META } from '@/data/nodeTypes';

// ─── 노드 타입 설정 (NODE_TYPE_META에서 파생) ──────────────────────────────

interface NodeConfig {
  icon: React.ComponentType<{ className?: string }>;
  labelKey: string;
  /** 데스크탑 툴팁에 표시할 키보드 단축키 (NodePalette 기준 통일) */
  shortcut?: string;
}

const NODE_CONFIGS: Partial<Record<CanvasNodeType, NodeConfig>> = Object.fromEntries(
  NODE_TYPE_META.map((m) => [
    m.type,
    {
      icon: m.icon,
      labelKey: `nodePalette.types.${m.paletteKey}.label`,
      shortcut: m.shortcut,
    },
  ]),
);

// ─── HTML5 DnD 핸들러 (데스크탑) ───────────────────────────────────────────

function nodeDragStart(e: React.DragEvent, type: CanvasNodeType) {
  e.dataTransfer.setData('application/reactflow', type);
  e.dataTransfer.effectAllowed = 'move';
}

// ─── 스크롤 영역 직접 노드 (탭하면 즉시 추가) ─────────────────────────────

const DIRECT_NODES: CanvasNodeType[] = [
  'text', 'sticky', 'file', 'link', 'group', 'embed', 'markdown',
];

// ─── 카테고리 노드 (탭하면 팝업) ──────────────────────────────────────────

type CategoryId = 'flowchart' | 'mindmap' | 'erd' | 'etc';

interface Category {
  id: CategoryId;
  label: string;
  labelKey: string;
  nodes: CanvasNodeType[];
}

const CATEGORY_CONFIGS: Array<{ id: CategoryId; labelKey: string; nodes: CanvasNodeType[] }> = [
  {
    id: 'flowchart',
    labelKey: 'mobileNodeBar.categories.flowchart',
    nodes: ['flowchart-start', 'flowchart-process', 'flowchart-decision', 'flowchart-end'],
  },
  {
    id: 'mindmap',
    labelKey: 'mobileNodeBar.categories.mindmap',
    nodes: ['mindmap-root', 'mindmap-branch', 'mindmap-leaf'],
  },
  {
    id: 'erd',
    labelKey: 'mobileNodeBar.categories.erd',
    nodes: ['erd-entity'],
  },
  {
    id: 'etc',
    labelKey: 'mobileNodeBar.categories.etc',
    nodes: ['sequence-participant', 'org-profile', 'timeline-event', 'timeline-milestone'],
  },
];

// ─── Props ─────────────────────────────────────────────────────────────────

export interface MobileNodeBarProps {
  onAddNode: (type: CanvasNodeType) => void;
  toolMode: ToolMode;
  onToolModeChange: (mode: ToolMode) => void;
  /** Hide the bar (mobile panel open) — fades out with transition, desktop unaffected */
  hidden?: boolean;
}

// ─── NodeTooltipBtn — 아이콘 전용 + 롱프레스(모바일)/호버(데스크탑) 툴팁 (#351) ──

interface NodeTooltipBtnProps {
  label: string;
  title: string;
  onClick: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  children: React.ReactNode;
  className?: string;
}

function NodeTooltipBtn({
  label,
  title,
  onClick,
  onDragStart,
  children,
  className,
}: NodeTooltipBtnProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => setTooltipOpen(false), 1200);
  }, [clearCloseTimer]);

  // Long-press handler — stops propagation so canvas grid long-press doesn't fire
  const longPress = useLongPress({
    delay: 500,
    onLongPress: (_pos, _target) => {
      setTooltipOpen(true);
      scheduleClose();
    },
  });

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      // Prevent canvas background from receiving this long-press
      e.stopPropagation();
      longPress.onTouchStart(e);
    },
    [longPress]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      longPress.onTouchMove(e);
    },
    [longPress]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      e.stopPropagation();
      longPress.onTouchEnd(e);
    },
    [longPress]
  );

  return (
    <Tooltip.Root open={tooltipOpen} onOpenChange={setTooltipOpen} delayDuration={300}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          draggable={!!onDragStart}
          onDragStart={onDragStart}
          onClick={onClick}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className={cn(
            'flex shrink-0 snap-start flex-col items-center justify-center',
            'h-11 min-w-[44px] rounded-xl px-1 transition-all active:scale-95',
            'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]',
            'cursor-grab active:cursor-grabbing',
            className,
          )}
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={8}
          className={cn(
            'rounded-lg px-2.5 py-1.5 text-xs font-medium',
            'bg-[var(--color-text-primary)] text-[var(--color-surface)]',
            'shadow-xl',
            'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
          style={{ zIndex: Z_INDEX.overlay }}
        >
          {title}
          <Tooltip.Arrow className="fill-[var(--color-text-primary)]" width={10} height={5} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// ─── CategoryPopup ─────────────────────────────────────────────────────────

function CategoryPopup({
  category,
  style,
  onAddNode,
  onClose,
}: {
  category: Category;
  style: { left: number; bottom: number };
  onAddNode: (type: CanvasNodeType) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('canvas');
  const [visible, setVisible] = useState(false);

  // Spring-in animation: render first then animate
  useEffect(() => {
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div
      className={cn(
        'fixed flex flex-col gap-0.5 p-1.5',
        'rounded-2xl border border-[var(--glass-border)]',
        'bg-[var(--glass-bg-bar)] backdrop-blur-xl shadow-xl',
        // Spring animation via CSS cubic-bezier
        'transition-all duration-[280ms]',
        'ease-[cubic-bezier(0.34,1.56,0.64,1)]',
        visible
          ? 'translate-y-0 scale-100 opacity-100'
          : 'translate-y-2 scale-95 opacity-0',
      )}
      style={{ left: Math.min(style.left, window.innerWidth - 168), bottom: style.bottom, zIndex: Z_INDEX.dropdown }}
    >
      {category.nodes.map((type) => {
        const config = NODE_CONFIGS[type];
        if (!config) return null;
        const Icon = config.icon;
        const label = t(config.labelKey);
        return (
          <button
            key={type}
            type="button"
            draggable
            onDragStart={(e) => { nodeDragStart(e, type); onClose(); }}
            onClick={() => { onAddNode(type); onClose(); }}
            className={cn(
              'flex items-center gap-2 rounded-xl px-3 py-2',
              'text-left text-sm text-[var(--color-text-primary)] transition-all active:scale-95',
              'hover:bg-[var(--color-hover)] cursor-grab active:cursor-grabbing',
            )}
            aria-label={label}
          >
            <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" />
            <span className="whitespace-nowrap font-medium">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ─── MobileNodeBar ─────────────────────────────────────────────────────────

export const MobileNodeBar = memo(function MobileNodeBar({
  onAddNode,
  toolMode,
  onToolModeChange,
  hidden = false,
}: MobileNodeBarProps) {
  const {
    t,
    canUndo,
    canRedo,
    undo,
    redo,
    openCategory,
    setOpenCategory,
    popupStyle,
    barRef,
    handleCategoryClick,
    isSelectMode,
  } = useMobileNodeBarVM({ toolMode });

  return (
    <Tooltip.Provider delayDuration={300}>
      <div
        ref={barRef}
        data-testid="mobile-node-bar"
        className={cn(
          // #784: md:hidden 복원 — 데스크탑에서 NodePalette와 이중 표시 방지
          'fixed bottom-4 left-1/2 -translate-x-1/2 md:hidden',
          'max-w-[calc(100vw-16px)]',
          'rounded-2xl border border-[var(--glass-border)]',
          'bg-[var(--glass-bg-bar)] backdrop-blur-xl',
          'shadow-xl',
          'pb-[env(safe-area-inset-bottom,0px)]',
          'touch-none',
          // #1114: smooth hide when a mobile bottom-sheet panel is open
          'transition-all duration-200',
          hidden && 'opacity-0 translate-y-2 pointer-events-none',
        )}
        style={{ zIndex: Z_INDEX.dropdown }}
      >
        <div className="flex items-center px-1 py-1">

          {/* ── 좌측 고정: Undo / Redo / Select ── */}
          <div className="flex shrink-0 items-center gap-0.5">
            <CanvasIconBtn size="md" title={t('mobileNodeBar.undo')} tooltip disabled={!canUndo} onClick={undo}>
              <Undo2 className="h-5 w-5" />
            </CanvasIconBtn>
            <CanvasIconBtn size="md" title={t('mobileNodeBar.redo')} tooltip disabled={!canRedo} onClick={redo}>
              <Redo2 className="h-5 w-5" />
            </CanvasIconBtn>
            <CanvasIconBtn
              size="md"
              title={isSelectMode ? t('mobileNodeBar.switchToPointer') : t('mobileNodeBar.selectMode')}
              tooltip
              active={false}
              onClick={() => onToolModeChange(isSelectMode ? 'pointer' : 'select')}
              className={isSelectMode ? 'text-[var(--color-primary-500)]' : ''}
            >
              {isSelectMode ? <MousePointer2 className="h-5 w-5" /> : <Hand className="h-5 w-5" />}
            </CanvasIconBtn>
          </div>

          {/* ── 구분선 ── */}
          <div className="mx-1.5 h-6 w-px shrink-0 bg-[var(--color-border)]" />

          {/* ── 우측 스크롤 영역 ── */}
          <div className="relative min-w-0 flex-1">
            <div
              className="nodrag flex items-center gap-0.5 overflow-x-auto scroll-smooth scrollbar-none snap-x touch-pan-x"
              style={{ WebkitOverflowScrolling: 'touch' }}
              data-scrollable
            >
              {/* 직접 노드 — 아이콘 전용 + 롱프레스/호버 툴팁 (#351) */}
              {DIRECT_NODES.map((type) => {
                const config = NODE_CONFIGS[type];
                if (!config) return null;
                const Icon = config.icon;
                const label = t(config.labelKey);
                const title = config.shortcut ? `${label} [${config.shortcut}]` : label;
                return (
                  <NodeTooltipBtn
                    key={type}
                    label={label}
                    title={title}
                    onClick={() => onAddNode(type)}
                    onDragStart={(e) => nodeDragStart(e, type)}
                  >
                    <Icon className="h-5 w-5" />
                  </NodeTooltipBtn>
                );
              })}

              {/* 카테고리 버튼 (▲ 팝업) — 아이콘 전용 + 호버 툴팁 */}
              {CATEGORY_CONFIGS.map((cat) => {
                const catLabel = t(cat.labelKey);
                const isOpen = openCategory === cat.id;
                const catBtn = (
                  <button
                    key={cat.id}
                    type="button"
                    aria-label={catLabel}
                    data-nodebar-catbtn
                    onClick={(e) => handleCategoryClick(cat.id, e.currentTarget)}
                    className={cn(
                      'flex shrink-0 snap-start flex-col items-center justify-center gap-0.5',
                      'h-11 min-w-[44px] rounded-xl px-1 transition-all active:scale-95',
                      isOpen
                        ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]',
                    )}
                  >
                    <div className="relative flex items-center justify-center">
                      {(() => {
                        const firstNode = cat.nodes[0];
                        const Icon = firstNode ? NODE_CONFIGS[firstNode]?.icon : undefined;
                        return Icon ? <Icon className="h-5 w-5" /> : null;
                      })()}
                      <ChevronUp
                        className={cn(
                          'absolute -right-2.5 -top-1.5 h-2.5 w-2.5 transition-transform duration-200',
                          isOpen ? 'rotate-180' : '',
                        )}
                      />
                    </div>
                  </button>
                );

                return (
                  <Tooltip.Root key={cat.id} delayDuration={300}>
                    <Tooltip.Trigger asChild>{catBtn}</Tooltip.Trigger>
                    <Tooltip.Portal>
                      <Tooltip.Content
                        side="top"
                        sideOffset={8}
                        className={cn(
                          'rounded-lg px-2.5 py-1.5 text-xs font-medium',
                          'bg-[var(--color-text-primary)] text-[var(--color-surface)]',
                          'shadow-xl',
                          'animate-in fade-in-0 zoom-in-95',
                        )}
                        style={{ zIndex: Z_INDEX.overlay }}
                      >
                        {catLabel}
                        <Tooltip.Arrow className="fill-[var(--color-text-primary)]" width={10} height={5} />
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  </Tooltip.Root>
                );
              })}

              {/* 스크롤 끝 여백 */}
              <div className="w-4 shrink-0" />
            </div>

            {/* 우측 fade gradient — 스크롤 힌트 */}
            <div
              className="pointer-events-none absolute right-0 top-0 bottom-0 w-10"
              style={{
                background: 'linear-gradient(to left, var(--color-surface) 0%, transparent 100%)',
                opacity: 0.95,
              }}
            />
          </div>
        </div>
      </div>

      {/* 카테고리 팝업 — portal로 overflow 제약 없이 렌더 */}
      {openCategory && (() => {
        const activeCatConfig = CATEGORY_CONFIGS.find((c) => c.id === openCategory);
        const activeCat = activeCatConfig ? { ...activeCatConfig, label: t(activeCatConfig.labelKey) } : null;
        if (!activeCat) return null;
        return createPortal(
          <div data-nodebar-popup>
            <CategoryPopup
              category={activeCat}
              style={popupStyle}
              onAddNode={onAddNode}
              onClose={() => setOpenCategory(null)}
            />
          </div>,
          document.body,
        );
      })()}
    </Tooltip.Provider>
  );
});

export default MobileNodeBar;
