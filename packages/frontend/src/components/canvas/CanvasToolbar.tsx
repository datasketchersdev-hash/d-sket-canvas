import { memo } from 'react';
import {
  ChevronLeft,
  Save,
  Share2,
  Settings,
  Download,
  Upload,
  Sparkles,
  History,
  Mic,
  ClipboardList,
  Presentation,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { EditableText } from '@d-sket/design-system';
import { PresenceAvatarList } from '@/components/collaboration';
import { UndoRedoButtons } from '@/components/history';
import ZoomControls from './ZoomControls';
import { SttStatusIndicator } from '@/components/meeting/SttStatusIndicator';
import { type ToolMode } from '@/hooks/useCanvasGestures';
import type { Participant } from '@/types';
import { useCanvasToolbar } from './useCanvasToolbar';

interface CanvasToolbarProps {
  canvasId: string;
  onSave?: () => void;
  onShare?: () => void;
  onSettings?: () => void;
  onExport?: () => void;
  onImport?: () => void;
  onAIGenerate?: () => void;
  onHistoryOpen?: () => void;
  /** #76: Meeting start callback */
  onMeeting?: () => void;
  /** #76: Is meeting currently active (recording indicator) */
  isMeetingActive?: boolean;
  isAgendaVisible?: boolean;
  sttConnectionState?: 'connected' | 'connecting' | 'disconnected' | 'reconnecting';
  isSttConnecting?: boolean;
  /** #104: Open meeting history timeline panel */
  onMeetingHistory?: () => void;
  participants?: Participant[];
  onParticipantClick?: (participant: Participant) => void;
  /** 도구 모드: pointer(기본)=이동, select=lasso 선택 (UX-TOOL-MODE-001) */
  toolMode?: ToolMode;
  onToolModeChange?: (mode: ToolMode) => void;
  /** #1024: Start presentation mode */
  onPresent?: () => void;
}

/**
 * Main canvas editor toolbar
 * Contains navigation, name, history controls, zoom controls, and action buttons
 */
const CanvasToolbar = memo(function CanvasToolbar({
  canvasId,
  onSave,
  onShare,
  onSettings,
  onExport,
  onImport,
  onAIGenerate,
  onHistoryOpen,
  onMeeting,
  isMeetingActive = false,
  isAgendaVisible = false,
  sttConnectionState,
  onMeetingHistory,
  participants: _participants = [],
  onParticipantClick: _onParticipantClick,
  toolMode: _toolMode = 'pointer',
  onToolModeChange: _onToolModeChange,
  onPresent,
  isSttConnecting = false,
}: CanvasToolbarProps) {
  const {
    t,
    canvasName,
    isSaving,
    participants,
    isConnected,
    handleBack,
    handleFitView,
    renameMutation,
    lastSavedText,
  } = useCanvasToolbar({ canvasId, onSave });

  // STT status is now rendered by SttStatusIndicator component

  return (
    <div className="flex h-14 w-full shrink-0 items-center justify-between gap-3 overflow-hidden border-b border-[var(--glass-border)] bg-[var(--glass-bg-panel)] px-4 backdrop-blur-xl shadow-sm">
      {/* Left section - Navigation and canvas name */}
      <div className="flex min-w-[9rem] flex-1 items-center gap-3 overflow-hidden">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleBack}
          title={t('toolbar.backToHome')}
          aria-label={t('toolbar.backToHome')}
          data-testid="toolbar-back-btn"
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>

        <div className="h-6 w-px bg-[var(--glass-border)]" />

        {/* UX-TOOL-MODE-001: 데스크탑에서 Hand/Select 토글 제거
            — Smart Intent Detection 도입으로 모드 전환 불필요
            — 왼클릭=lasso, Space+드래그/중간버튼=팬, 모드 무관 */}

        <div className="flex min-w-0 max-w-[min(52vw,28rem)] flex-1 flex-col justify-center lg:max-w-[min(34vw,32rem)]">
          <EditableText
            value={canvasName}
            onSave={async (newName) => {
              await renameMutation.mutateAsync(newName);
            }}
            placeholder={t('rename.placeholder')}
            maxLength={100}
            className="w-full text-sm font-semibold text-[var(--color-text-primary)]"
            disabled={renameMutation.isPending}
          />
          {/* HEADER-001: 모바일에서 last-saved 텍스트 숨김 */}
          <span className="hidden max-w-full truncate whitespace-nowrap text-xs text-[var(--color-text-tertiary)] sm:block">
            {lastSavedText}
          </span>
        </div>

        {/* Connection status indicator — HEADER-001: 모바일 숨김 */}
        {participants.length > 0 && (
          <div className="hidden shrink-0 items-center gap-1 xl:flex">
            <span
              className={`h-2 w-2 rounded-full ${isConnected ? 'bg-green-500 dark:bg-green-400' : 'bg-red-500 dark:bg-red-400'}`}
            />
            <span className="text-xs text-[var(--color-text-tertiary)]">
              {isConnected ? t('toolbar.connected') : t('toolbar.disconnected')}
            </span>
          </div>
        )}

        <SttStatusIndicator
          sttConnectionState={sttConnectionState}
          isSttConnecting={isSttConnecting}
          showOnlyWhenActive
          isMeetingActive={isMeetingActive}
          className="hidden xl:flex"
        />
      </div>

      {/* Center section - History and zoom controls — HEADER-001: 모바일 숨김 */}
      {!isAgendaVisible && <div className="hidden shrink-0 xl:flex items-center gap-1">
        {/* Enhanced undo/redo controls with dropdown */}
        <UndoRedoButtons showDropdown={true} />

        {/* History browser button */}
        {onHistoryOpen && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onHistoryOpen}
            title={t('toolbar.viewHistory')}
            aria-label={t('toolbar.viewHistory')}
          >
            <History className="h-4 w-4" />
          </Button>
        )}

        <div className="mx-2 h-6 w-px bg-[var(--glass-border)]" />

        {/* Zoom controls */}
        <ZoomControls onFitView={handleFitView} />
      </div>}

      {/* Right section - Actions */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {/* #76: Meeting button — replaces floating mic */}
        {onMeeting && (
          <Button
            variant={isMeetingActive ? 'primary' : 'ghost'}
            size="sm"
            className="relative gap-1.5 hidden xl:inline-flex"
            onClick={onMeeting}
            title={t('mobileUtilityBar.mic')}
            aria-label={
              isMeetingActive ? t('mobileUtilityBar.micActive') : t('mobileUtilityBar.mic')
            }
            data-testid="toolbar-meeting-btn"
          >
            <Mic className={`h-4 w-4 ${isMeetingActive ? 'animate-pulse' : ''}`} />
            <span className="hidden sm:inline">
              {isMeetingActive ? t('mobileUtilityBar.micActive') : t('mobileUtilityBar.mic')}
            </span>
            {!isMeetingActive && (
              <span className="absolute -right-1 -top-1 hidden sm:flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                N
              </span>
            )}
            {isMeetingActive && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
            )}
          </Button>
        )}

        {/* #104: Meeting history button */}
        {onMeetingHistory && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onMeetingHistory}
            title={t('mobileUtilityBar.more')}
            aria-label={t('mobileUtilityBar.more')}
            className="hidden xl:inline-flex"
          >
            <ClipboardList className="h-4 w-4" />
          </Button>
        )}

        {/* AI Generate — HEADER-001: 모바일 아이콘만, 데스크탑 텍스트 포함 */}
        {!isAgendaVisible && <Button
          variant="ai"
          size="sm"
          className="gap-2 max-sm:bg-transparent max-sm:shadow-none max-sm:text-[var(--color-text-primary)]"
          onClick={onAIGenerate}
          data-testid="toolbar-ai-btn"
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden xl:inline">{t('toolbar.aiGenerate')}</span>
        </Button>}

        {/* HEADER-001: 모바일 숨김 — divider + Import/Export/Participants/Share/Settings */}
        <div className="hidden xl:block h-6 w-px bg-[var(--glass-border)]" />

        {onImport && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden xl:flex"
            onClick={onImport}
            title={t('toolbar.importCanvas')}
            aria-label={t('toolbar.importCanvas')}
            data-testid="toolbar-import-btn"
          >
            <Upload className="h-4 w-4" />
          </Button>
        )}
        {onPresent && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden xl:flex"
            onClick={onPresent}
            title="Present (P)"
            aria-label="Start presentation"
            data-testid="toolbar-present-btn"
          >
            <Presentation className="h-4 w-4" />
          </Button>
        )}
        {onExport && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden xl:flex"
            onClick={onExport}
            title={t('toolbar.exportCanvas')}
            aria-label={t('toolbar.exportCanvas')}
            data-testid="toolbar-export-btn"
          >
            <Download className="h-4 w-4" />
          </Button>
        )}

        {/* Phase 3-A: Presence 아바타 목록 (최대 3 + "+N명") */}
        <PresenceAvatarList className="hidden xl:flex" />

        {onShare && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden xl:flex"
            onClick={onShare}
            title={t('mobileUtilityBar.share')}
            aria-label={t('mobileUtilityBar.share')}
            data-testid="toolbar-share-btn"
          >
            <Share2 className="h-4 w-4" />
          </Button>
        )}

        {onSettings && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden xl:flex"
            onClick={onSettings}
            title={t('settings.title')}
            aria-label={t('settings.title')}
            data-testid="toolbar-settings-btn"
          >
            <Settings className="h-4 w-4" />
          </Button>
        )}

        {/* Save button — HEADER-001: 모바일 아이콘만 */}
        <Button
          variant="primary"
          size="sm"
          className="gap-2 max-sm:bg-transparent max-sm:shadow-none max-sm:text-[var(--color-text-primary)]"
          onClick={onSave}
          disabled={isSaving}
          isLoading={isSaving}
          data-testid="toolbar-save-btn"
          aria-label={t('toolbar.save')}
          title={t('toolbar.save')}
        >
          <Save className="h-4 w-4" />
          <span className="hidden xl:inline">{t('toolbar.save')}</span>
        </Button>
      </div>
    </div>
  );
});

export default CanvasToolbar;
