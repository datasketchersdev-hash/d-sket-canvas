/**
 * MobileUtilityBar v4 — 모바일 전용 상단 우측 유틸리티 바
 * MOBILE-UX-001-v2 / #352 공유 버튼 추가
 * #353 마이크 표시 + 회의 중 비활성화
 * #354 더보기(⋯) 메뉴 — Import/Export
 * #937 더보기(⋯) 메뉴 — 캔버스 설정 추가
 *
 * ## 배치
 *   top-16 (64px) — CanvasToolbar(44px) 아래 우측 고정
 *   right-2 — 화면 우측 여백
 *
 * ## 구성 (v4)
 *   [⊞ 그리드][⛶ FitView][🔍 검색][💬 댓글][↗ 공유][🎤 마이크][⋯ 더보기]
 *   — 텍스트 라벨 없이 아이콘만
 *
 * ## 조건
 *   xl:hidden — 1280px 미만(모바일/태블릿 compact layout)에서 표시
 *   ⚠️ ReactFlowProvider 내부에서만 사용 가능 (useReactFlow 의존)
 */

import { memo } from 'react';
import {
  Maximize,
  Search,
  MessageCircle,
  Share2,
  Mic,
  MoreHorizontal,
  Upload,
  Download,
  Settings,
  List,
  MapPin,
} from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useTranslation } from 'react-i18next';

import { CanvasIconBtn } from './CanvasIconBtn';
import { GridToggleIcon } from './GridToggleIcon';
import { cn } from '@/lib/utils';
import { useMobileUtilityBar } from '@/hooks/useMobileUtilityBar';

// ─── Props ─────────────────────────────────────────────────────────────────

export interface MobileUtilityBarProps {
  isGridVisible: boolean;
  onToggleGrid: () => void;
  isMinimapVisible: boolean;
  onToggleMinimap: () => void;
  onFitMeetingAgenda?: () => void;
  onCommandPalette: () => void;
  onToggleComment: () => void;
  commentActive: boolean;
  /** #352: 공유 다이얼로그 열기 */
  onShare?: () => void;
  /** 회의 시작 설정 열기 */
  onMeeting?: () => void;
  onToggleMeetingPanel?: () => void;
  meetingPanelOpen?: boolean;
  /** #354: Import 다이얼로그 열기 */
  onImport?: () => void;
  /** #354: Export 다이얼로그 열기 */
  onExport?: () => void;
  /** #937: 캔버스 설정 다이얼로그 열기 */
  onSettings?: () => void;
  /** #951: 아웃라인 패널 토글 */
  onToggleOutline?: () => void;
  /** #951: 아웃라인 활성 상태 */
  outlineActive?: boolean;
}

// ─── MobileUtilityBar ──────────────────────────────────────────────────────

export const MobileUtilityBar = memo(function MobileUtilityBar({
  isGridVisible,
  onToggleGrid,
  isMinimapVisible,
  onToggleMinimap,
  onFitMeetingAgenda,
  onCommandPalette,
  onToggleComment,
  commentActive,
  onShare,
  onMeeting,
  onToggleMeetingPanel,
  meetingPanelOpen,
  onImport,
  onExport,
  onSettings,
  onToggleOutline,
  outlineActive,
}: MobileUtilityBarProps) {
  const {
    t,
    isMeetingActive,
    isMoreOpen,
    setIsMoreOpen,
    hasMoreItems,
    handleFitView,
    handleImport,
    handleExport,
    handleSettings,
  } = useMobileUtilityBar({ onImport, onExport, onSettings });
  const { t: tm } = useTranslation('meeting');

  const activeMeetingPanelToggle = isMeetingActive ? onToggleMeetingPanel : undefined;
  let meetingLabel = t('mobileUtilityBar.mic');
  if (activeMeetingPanelToggle) {
    meetingLabel = t(meetingPanelOpen ? 'mobileUtilityBar.collapseMeetingPanel' : 'mobileUtilityBar.openMeetingPanel');
  } else if (isMeetingActive) {
    meetingLabel = t('mobileUtilityBar.micDisabled');
  }

  return (
    <div data-canvas-mobile-toolbar className="xl:hidden fixed top-[max(64px,env(safe-area-inset-top,0px))] right-2 z-40 max-h-[calc(100dvh-80px)] overflow-y-auto">
      <div className="flex flex-wrap items-center gap-1">
        {/* ── 그리드 토글 ── */}
        <CanvasIconBtn
          size="md"
          title={isGridVisible ? t('mobileUtilityBar.hideGrid') : t('mobileUtilityBar.showGrid')}
          onClick={onToggleGrid}
          className="overflow-hidden"
        >
          <GridToggleIcon isGridVisible={isGridVisible} />
        </CanvasIconBtn>

        {/* ── 미니맵 토글 ── */}
        <CanvasIconBtn
          size="md"
          title={isMinimapVisible ? t('minimap.hide') : t('minimap.show')}
          active={isMinimapVisible}
          onClick={onToggleMinimap}
        >
          <MapPin className="h-4 w-4" />
        </CanvasIconBtn>

        {/* ── FitView ── */}
        <CanvasIconBtn
          size="md"
          title={onFitMeetingAgenda ? tm('agenda.focus') : t('mobileUtilityBar.fitView')}
          onClick={onFitMeetingAgenda ?? handleFitView}
        >
          <Maximize className="h-4 w-4" />
        </CanvasIconBtn>

        {/* ── 검색 ── */}
        <CanvasIconBtn
          size="md"
          title={t('mobileUtilityBar.search')}
          onClick={onCommandPalette}
        >
          <Search className="h-4 w-4" />
        </CanvasIconBtn>

        {/* ── 아웃라인 (#951) ── */}
        {onToggleOutline && (
          <CanvasIconBtn
            size="md"
            title={outlineActive ? 'Hide outline' : 'Show outline'}
            active={outlineActive}
            onClick={onToggleOutline}
          >
            <List className="h-4 w-4" />
          </CanvasIconBtn>
        )}

        {/* ── 댓글 ── */}
        <CanvasIconBtn
          size="md"
          title={commentActive ? t('mobileUtilityBar.hideComments') : t('mobileUtilityBar.showComments')}
          active={commentActive}
          onClick={onToggleComment}
        >
          <MessageCircle className="h-4 w-4" />
        </CanvasIconBtn>

        {/* ── 공유 (#352) ── */}
        {onShare && (
          <CanvasIconBtn
            size="md"
            title={t('mobileUtilityBar.share')}
            onClick={onShare}
          >
            <Share2 className="h-4 w-4" />
          </CanvasIconBtn>
        )}

        {/* 회의 중에는 현재 캔버스의 전사 패널을 열고 접는다. */}
        {onMeeting && (
          <CanvasIconBtn
            size="md"
            title={meetingLabel}
            active={isMeetingActive}
            disabled={isMeetingActive && !activeMeetingPanelToggle}
            onClick={activeMeetingPanelToggle ?? onMeeting}
            aria-expanded={activeMeetingPanelToggle ? meetingPanelOpen : undefined}
            className={activeMeetingPanelToggle ? 'hidden md:flex' : undefined}
          >
            <Mic
              className={cn(
                'h-4 w-4',
                isMeetingActive && 'animate-pulse text-red-400',
              )}
            />
          </CanvasIconBtn>
        )}

        {/* ── 더보기 (#354) — Import / Export ─────────────────────────────────
            데스크탑 툴바에는 있지만 모바일에서 hidden 처리된 기능들 노출
        ─────────────────────────────────────────────────────────────────────── */}
        {hasMoreItems && (
          <DropdownMenu.Root open={isMoreOpen} onOpenChange={setIsMoreOpen}>
            <DropdownMenu.Trigger asChild>
              <span>
                <CanvasIconBtn
                  size="md"
                  title={t('mobileUtilityBar.more')}
                  active={isMoreOpen}
                  onClick={() => {/* controlled by DropdownMenu.Root */}}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </CanvasIconBtn>
              </span>
            </DropdownMenu.Trigger>

            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className={cn(
                  'z-50 min-w-[160px] overflow-hidden rounded-2xl border p-1',
                  'bg-[var(--glass-bg-bar)] backdrop-blur-md',
                  'border-[var(--glass-border)] shadow-lg',
                  'animate-in fade-in-0 zoom-in-95',
                )}
                sideOffset={6}
                align="end"
              >
                {onImport && (
                  <DropdownMenu.Item
                    className={cn(
                      'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
                      'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]',
                    )}
                    onSelect={handleImport}
                  >
                    <Upload className="h-4 w-4 shrink-0" />
                    <span>{t('mobileUtilityBar.import')}</span>
                  </DropdownMenu.Item>
                )}

                {onExport && (
                  <DropdownMenu.Item
                    className={cn(
                      'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
                      'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]',
                    )}
                    onSelect={handleExport}
                  >
                    <Download className="h-4 w-4 shrink-0" />
                    <span>{t('mobileUtilityBar.export')}</span>
                  </DropdownMenu.Item>
                )}

                {onSettings && (
                  <DropdownMenu.Item
                    className={cn(
                      'relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none transition-colors',
                      'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]',
                    )}
                    onSelect={handleSettings}
                  >
                    <Settings className="h-4 w-4 shrink-0" />
                    <span>{t('mobileUtilityBar.settings')}</span>
                  </DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        )}
      </div>
    </div>
  );
});

export default MobileUtilityBar;
