import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import CanvasToolbar from '@/components/canvas/CanvasToolbar';
import { MeetingStartDialog, MeetingEndDialog } from '@/components/meeting';
import { getCanvasState } from '@/hooks/mvvm/useCanvasVM'; // non-reactive snapshot
import { useEditorWSToast } from '@/hooks/mvvm/useEditorWSToast';
import { GuestActionGate, type GuestActionKey } from '@/components/guest/GuestActionGate';
import { GuestBanner } from '@/components/guest/GuestBanner';
import type { Participant } from '@/types';
import type { ToolMode } from '@/hooks/useCanvasGestures';
import type { DialogState } from '@/hooks/useCanvasDialogs';
import type { MeetingSttConnectionState } from '@/hooks/useMeetingSession';

export interface EditorToolbarLayerProps {
  canvasId: string;
  saveNow: () => void;
  openDialog: (name: keyof DialogState) => void;
  closeDialog: (name: keyof DialogState) => void;
  dialogs: DialogState;

  // Auto-save blocked banner
  autoSaveBlocked: boolean;
  isGuestMode?: boolean;

  // Meeting
  isMeetingActive: boolean;
  isAgendaVisible?: boolean;
  isMeetingEndDialogOpen: boolean;
  setIsMeetingEndDialogOpen: (open: boolean) => void;
  meetingNodesCreated: number;
  agendaRevision?: number;
  handleMeetingStart: (config: { title: string; language: string; transcriptEnabled: boolean; summaryEnabled: boolean; mindmapMode?: boolean; agendaMode?: boolean; focusMode?: boolean; templateId?: string }) => Promise<void>;
  sttConnectionState?: MeetingSttConnectionState;
  isSttConnecting?: boolean;
  onFitView: () => void;

  // Toolbar
  participants: Participant[];
  handleParticipantClick: (participant: Participant) => void;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  /** #1024: Start presentation mode */
  onPresent?: () => void;
}

export function EditorToolbarLayer({
  canvasId,
  saveNow,
  openDialog,
  closeDialog,
  dialogs,
  autoSaveBlocked,
  isGuestMode = false,
  isMeetingActive,
  isAgendaVisible,
  isMeetingEndDialogOpen,
  setIsMeetingEndDialogOpen,
  meetingNodesCreated,
  agendaRevision,
  handleMeetingStart,
  sttConnectionState,
  isSttConnecting = false,
  onFitView,
  participants,
  handleParticipantClick,
  toolMode,
  setToolMode,
  onPresent,
}: EditorToolbarLayerProps) {
  const { t } = useTranslation('editor');
  const [guestGateAction, setGuestGateAction] = useState<GuestActionKey | null>(null);
  const activeSttState = isMeetingActive ? sttConnectionState : undefined;
  // #1201: WS 연결 토스트 (사이드이펙트만 — VM 훅이 흡수)
  useEditorWSToast();

  const requireLogin = useCallback((action: GuestActionKey) => {
    setGuestGateAction(action);
  }, []);

  // #1004: 자동 저장 비활성화 시 백업 JSON 다운로드
  // getState() 사용 — 렌더링에 nodes/edges 불필요, 콜백 호출 시점에만 읽음
  const downloadBackup = useCallback(() => {
    const { nodes, edges } = getCanvasState();
    const data = JSON.stringify({ nodes, edges }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canvas-backup-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  return (
    <>
      {/* #833: Auto-save permanently blocked banner */}
      {autoSaveBlocked && (
        <div role="alert" className="flex items-center justify-between gap-3 border-b border-warning-300 bg-warning-50 px-4 py-2 dark:border-warning-700 dark:bg-warning-950">
          <span className="text-sm font-medium text-warning-800 dark:text-warning-200">
            {t('autoSave.blocked')}
          </span>
          {/* #1004: 복구 액션 — 지금 저장 + 백업 다운로드 */}
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={saveNow} className="border-warning-400 text-warning-800 hover:bg-warning-100 dark:text-warning-200">
              {t('autoSave.saveNow')}
            </Button>
            <Button variant="outline" size="sm" onClick={downloadBackup} className="border-warning-400 text-warning-800 hover:bg-warning-100 dark:text-warning-200">
              {t('autoSave.downloadBackup', '백업 다운로드')}
            </Button>
          </div>
        </div>
      )}

      {isGuestMode && <GuestBanner />}

      {/* Toolbar — natural flex sibling above the canvas */}
      <CanvasToolbar
        canvasId={canvasId}
        onSave={isGuestMode ? () => requireLogin('save') : saveNow}
        onShare={isGuestMode ? () => requireLogin('share') : () => openDialog('share')}
        onSettings={() => openDialog('settings')}
        onExport={() => openDialog('export')}
        onImport={() => openDialog('import')}
        onAIGenerate={isGuestMode ? () => requireLogin('ai') : () => openDialog('ai')}
        onHistoryOpen={isGuestMode ? () => requireLogin('history') : () => openDialog('history')}
        onMeeting={isGuestMode ? () => requireLogin('meeting') : () => openDialog('meeting')}
        onMeetingHistory={isGuestMode ? () => requireLogin('meeting') : () => openDialog('meetingHistory')}
        isMeetingActive={isMeetingActive}
        isAgendaVisible={isAgendaVisible}
        sttConnectionState={activeSttState}
        isSttConnecting={isSttConnecting}
        participants={participants}
        onParticipantClick={handleParticipantClick}
        toolMode={toolMode}
        onToolModeChange={setToolMode}
        onPresent={onPresent}
      />

      <GuestActionGate
        open={guestGateAction !== null}
        action={guestGateAction}
        onOpenChange={(open) => {
          if (!open) setGuestGateAction(null);
        }}
      />

      {/* Meeting Start Dialog */}
      {!isGuestMode && (
        <MeetingStartDialog
        isOpen={dialogs.meeting}
        onClose={() => closeDialog('meeting')}
        onStart={handleMeetingStart}
        sttConnectionState={activeSttState}
        isSttConnecting={isSttConnecting}
      />
      )}

      {/* Meeting End Dialog — shown after meeting:summary WS event */}
      <MeetingEndDialog
        isOpen={isMeetingEndDialogOpen}
        onClose={() => setIsMeetingEndDialogOpen(false)}
        nodesCreatedCount={meetingNodesCreated}
        agendaRevision={agendaRevision}
        onFitView={onFitView}
        onShare={() => openDialog('share')}
      />
    </>
  );
}
