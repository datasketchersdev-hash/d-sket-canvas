import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ToastCard } from '@d-sket/design-system';
import { SaveRecoveryDialog } from './SaveRecoveryDialog';
import { Upload } from 'lucide-react';
import { CanvasLocalToast } from './CanvasLocalToast';
import { UploadToast, type UploadToastData } from './UploadToast';

import { HistoryBrowser } from '@/components/history';
import { ConflictDialogContainer } from '@/components/collaboration';
import { ShareDialog } from '@/components/sharing';
import { CommentPanel } from '@/components/comment';
import { ExportDialog, ImportDialog } from '@/components/export';
import { CanvasSettingsDialog } from '@/components/canvas/CanvasSettingsDialog';
import { CommandPalette } from '@/components/canvas/CommandPalette';
import { NodeSearch } from '@/components/canvas/NodeSearch';
import { OnboardingTutorial, CoachMark, isOnboardingCompleted } from '@/components/onboarding';
import type { CanvasNodeType, CanvasSettings, Participant } from '@/types';
import type { DialogState } from '@/hooks/useCanvasDialogs';

export interface EditorDialogLayerProps {
  canvasId: string;
  canvasName: string;
  dialogs: DialogState;
  openDialog: (name: keyof DialogState) => void;
  closeDialog: (name: keyof DialogState) => void;
  toggleDialog: (name: keyof DialogState) => void;

  // History
  historyToast: { message: string } | null;

  // Command palette
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean) => void;

  // Node search
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;

  // Upload state
  isDraggingFile: boolean;
  uploadToast: UploadToastData | null;

  // Canvas settings
  settings: CanvasSettings;
  handleSettingsSave: (name: string, newSettings: CanvasSettings) => Promise<void>;

  // Export/Import
  handleExportComplete: (url: string, filename: string) => void;
  handleImportComplete: (nodesImported: number, edgesImported: number) => Promise<void>;
  handleSelectImportPosition: () => void;
  importPosition: { x: number; y: number } | null;

  // Node actions
  handleAddNode: (type: CanvasNodeType, position?: { x: number; y: number }) => void;

  // Collaboration participants
  participants: Participant[];

  // Selection
  selectedNodeIds: string[];

  // Navigation
  onNavigateHome: () => void;
  onFitView: () => void;

  // Grid/Comment toggles (used by CommandPalette)
  isGridVisible: boolean;
  onToggleGrid: () => void;

  // History actions
  handleCommandPaletteUndo: () => void;
  handleCommandPaletteRedo: () => void;

  // Save
  saveNow: () => void;
  mobileOnboardingOpen?: boolean;
  suspendOnboarding?: boolean;
}

export function EditorDialogLayer({
  canvasId,
  canvasName,
  dialogs,
  openDialog,
  closeDialog,
  toggleDialog,
  historyToast,
  isCommandPaletteOpen,
  setIsCommandPaletteOpen,
  isSearchOpen,
  setIsSearchOpen,
  isDraggingFile,
  uploadToast,
  settings,
  handleSettingsSave,
  handleExportComplete,
  handleImportComplete,
  handleSelectImportPosition,
  importPosition,
  handleAddNode,
  participants,
  selectedNodeIds,
  onNavigateHome,
  onFitView,
  isGridVisible: _isGridVisible,
  onToggleGrid,
  handleCommandPaletteUndo,
  handleCommandPaletteRedo,
  saveNow,
  mobileOnboardingOpen = false,
  suspendOnboarding = false,
}: EditorDialogLayerProps) {
  const { t } = useTranslation('editor');
  // #1019: 튜토리얼 다시 보기 — Settings에서 요청 시 forceShow=true
  const [showTutorialForce, setShowTutorialForce] = useState(false);
  const handleReplayTutorial = useCallback(() => {
    try { localStorage.removeItem('onboarding_completed'); } catch { /* storage 접근 실패는 무시 */ }
    setShowTutorialForce(true);
  }, []);

  return (
    <>
      {/* History Browser */}
      <HistoryBrowser
        canvasId={canvasId}
        isOpen={dialogs.history}
        onClose={() => closeDialog('history')}
      />

      {/* History toast notification */}
      {historyToast && (
        <CanvasLocalToast>
          <ToastCard title={historyToast.message} role="status" />
        </CanvasLocalToast>
      )}

      <SaveRecoveryDialog />
      {/* Conflict resolution dialog */}
      <ConflictDialogContainer />

      {/* Share Dialog */}
      <ShareDialog
        canvasId={canvasId}
        canvasName={canvasName}
        isOpen={dialogs.share}
        onClose={() => closeDialog('share')}
        currentUserRole="owner"
      />

      {/* Comment Panel */}
      <CommentPanel
        canvasId={canvasId}
        isOpen={dialogs.comment}
        onClose={() => closeDialog('comment')}
        mentionUsers={participants.map((p) => ({
          id: p.id,
          name: p.name,
          email: p.email || '',
          avatarUrl: p.avatarUrl,
        }))}
        selectedNodeId={selectedNodeIds.length === 1 ? selectedNodeIds[0] : undefined}
      />

      {/* Export Dialog */}
      <ExportDialog
        canvasId={canvasId}
        canvasName={canvasName}
        isOpen={dialogs.export}
        onClose={() => closeDialog('export')}
        onExportComplete={handleExportComplete}
      />

      {/* Import Dialog */}
      <ImportDialog
        canvasId={canvasId}
        canvasName={canvasName}
        isOpen={dialogs.import}
        onClose={() => closeDialog('import')}
        onImportComplete={handleImportComplete}
        onSelectPosition={handleSelectImportPosition}
        positionOffset={importPosition}
      />

      {/* Canvas Settings Dialog */}
      <CanvasSettingsDialog
        canvasName={canvasName}
        settings={settings}
        isOpen={dialogs.settings}
        onClose={() => closeDialog('settings')}
        onSave={handleSettingsSave}
        onReplayTutorial={handleReplayTutorial}
      />

      {/* Drag and drop overlay for file uploads */}
      {isDraggingFile && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-primary-500/10 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-xl border-2 border-dashed border-primary-500 bg-[var(--color-surface)] p-12 shadow-xl">
            <Upload className="h-16 w-16 text-primary-500" aria-hidden="true" />
            <div className="text-center">
              <p className="text-lg font-medium text-[var(--color-text-primary)]">
                {t('upload.dropHere')}
              </p>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('upload.supportedFormats')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Upload toast (multi-file upload progress) — #869 컴포넌트 추출 */}
      {uploadToast && (
        <CanvasLocalToast>
          <UploadToast toast={uploadToast} />
        </CanvasLocalToast>
      )}

      {/* Command Palette — Cmd+K, desktop only, rendered outside ReactFlow */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onAddNode={handleAddNode}
        onOpenAI={() => openDialog('ai')}
        onOpenExport={() => openDialog('export')}
        onOpenImport={() => openDialog('import')}
        onOpenSettings={() => openDialog('settings')}
        onOpenShare={() => openDialog('share')}
        onOpenHistory={() => openDialog('history')}
        onSave={saveNow}
        onNewCanvas={onNavigateHome}
        onFitView={onFitView}
        onToggleGrid={onToggleGrid}
        onToggleComment={() => toggleDialog('comment')}
        onToggleOutline={() => toggleDialog('outline')}
        onUndo={handleCommandPaletteUndo}
        onRedo={handleCommandPaletteRedo}
      />

      {/* #88: Node search overlay */}
      <NodeSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      {/* #94: Onboarding tutorial for first-time users / #1019: 재진입 */}
      {!suspendOnboarding && !mobileOnboardingOpen && (
        <OnboardingTutorial
          forceShow={showTutorialForce}
          onComplete={() => setShowTutorialForce(false)}
        />
      )}

      {/* #109: Feature coach marks — shown after onboarding is complete */}
      {!suspendOnboarding && isOnboardingCompleted() && (
        <>
          <CoachMark
            featureKey="ai-generate"
            title={t('canvas:onboarding.steps.aiGenerate.title')}
            description={t('canvas:onboarding.steps.aiGenerate.description')}
            targetSelector='[data-testid="toolbar-ai-btn"]'
            position="bottom"
            delay={2000}
          />
        </>
      )}
    </>
  );
}
