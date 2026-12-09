/**
 * Editor — #1155-3 MVVM View
 *
 * View 전용: useEditor ViewModel 훅에서 반환된 state/callbacks만 사용.
 * orchestration 로직(훅 조합, 파생값, 복합 콜백, effects) 없음.
 *
 * 레이어 구조 (#1016 → #1155-3 MVVM):
 *   useEditor (orchestration ViewModel)
 *     ├── useEditorCanvas      — 노드/엣지/설정/인터랙션/드래그/리사이즈
 *     ├── useEditorCollaboration — WebSocket/커서/참가자
 *     ├── useEditorAutoSave    — 자동 저장/비콘/라이프사이클
 *     └── useEditorGestures    — 터치/제스처/pan/zoom
 */

import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet-async';
import {
  ReactFlow,
  ReactFlowProvider,
  Panel,
  type Node,
  ConnectionMode,
  SelectionMode,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '@/styles/editor.css';
import { AlertCircle, Maximize } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { ErrorBoundary } from '@d-sket/design-system';
import { nodeTypes } from '@/components/canvas/nodes';
import { edgeTypes, defaultEdgeOptions } from '@/components/canvas/edges';
import { NodeTypesProvider } from '@/contexts/NodeTypesContext';
import { MeetingSpeakerProvider } from '@/contexts/MeetingSpeakerContext';
import { AIChatPanel } from '@/components/ai';
import { MeetingControls, MeetingPanel, MeetingHistoryPanel, MeetingFlowPanel } from '@/components/meeting';
import { MeetingAgendaPreview } from '@/components/meeting/MeetingAgendaPreview';
import { OutlinePanel } from '@/components/canvas/OutlinePanel';
import { ResizeSnapContext } from '@/hooks/ResizeSnapContext';
import { resolveCanvasColor } from '@/lib/constants/colors';
import { reportReactError } from '@/lib/sentry';
import { EditorSkeleton } from '@/components/common/PageSkeletons';
import { NodeTypeChanger } from '@/components/canvas/NodeTypeChanger';
import type { CanvasNodeType } from '@/types';
import {
  EditorDialogLayer,
  EditorToolbarLayer,
  EditorMobileLayer,
  CanvasPanelOverlays,
} from '@/components/editor';
import { PresentationOverlay } from '@/components/editor/PresentationOverlay';
import { defaultNodeConfig } from '@/components/canvas/nodes';
import { shouldShowEditorAiAssistant } from '@/lib/editorFeatureFlags';

import { useEditor, isValidCanvasId } from '@/hooks/useEditor';
import { useIsMobile } from '@/hooks/useIsMobile';
import { lazy, Suspense } from 'react';
import { useMeetingAgendaVM } from '@/hooks/mvvm/useMeetingAgendaVM';

// #1277: DevDrawer — production에서 dynamic import 안 됨 → 0바이트
const DevDrawerLazy = __DEV_DRAWER__
  ? lazy(() => import('@/components/dev/DevDrawer').then((m) => ({ default: m.DevDrawer })))
  : null;

// ── Static constants ──────────────────────────────────────────────────────────

const NODE_TYPES_CTX_VALUE = { nodeTypes, defaultNodeConfig };
const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 } as const;

interface EditorErrorScreenProps {
  message: string;
  detail?: string;
  actionLabel: string;
  onAction: () => void;
}

function EditorErrorScreen({ message, detail, actionLabel, onAction }: EditorErrorScreenProps) {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-[var(--color-background)]">
      <div className="flex flex-col items-center gap-4 text-center">
        <AlertCircle className="h-12 w-12 text-error-500" />
        <p className="text-lg font-medium text-[var(--color-text-primary)]">{message}</p>
        {detail && (
          <p className="text-sm text-[var(--color-text-secondary)]">{detail}</p>
        )}
        <Button variant="primary" onClick={onAction}>{actionLabel}</Button>
      </div>
    </div>
  );
}

const getNodeColor = (node: Node): string => {
  if ('data' in node && node.data && typeof node.data === 'object' && 'color' in node.data) {
    const color = node.data.color as string | undefined;
    const resolved = resolveCanvasColor(color);
    if (resolved) return resolved;
  }
  return 'var(--color-primary-500)';
};

// ── CanvasEditorInner (View only) ─────────────────────────────────────────────

function CanvasEditorInner() {
  const { t } = useTranslation('editor');
  const { t: tm } = useTranslation('meeting');
  const vm = useEditor();
  const isMobile = useIsMobile();
  const agenda = useMeetingAgendaVM(vm.canvasId, vm.meeting.sessionId, vm.meeting.isLiveAgendaActive,
    !vm.isGuestMode && !vm.presentation.isActive && isValidCanvasId(vm.canvasId), vm.canvas.nodes,
    isMobile ? vm.reactFlowWrapper : undefined);
  const agendaVisible = agenda.visible;

  // ── Validation guards ────────────────────────────────────────────────────

  if (!isValidCanvasId(vm.canvasId)) {
    return (
      <EditorErrorScreen
        message={t('failedToLoad')}
        actionLabel={t('goBackHome')}
        onAction={() => vm.navigate('/')}
      />
    );
  }

  if (vm.canvas.isLoading) return <EditorSkeleton />;

  if (vm.canvas.error) {
    return (
      <EditorErrorScreen
        message={t('failedToLoad')}
        detail={vm.canvas.error}
        actionLabel={t('goBackHome')}
        onAction={() => vm.navigate('/')}
      />
    );
  }

  const canvasId = vm.canvasId;

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <NodeTypesProvider value={NODE_TYPES_CTX_VALUE}>
      <MeetingSpeakerProvider key={canvasId} recordingSpeaker={vm.meeting.recordingSpeaker} chooseRecordingSpeaker={vm.meeting.chooseRecordingSpeaker}>
      <div
        data-testid="editor-viewport"
        className={`editor-viewport editor-fadein fixed inset-x-0 top-0 flex h-dvh flex-col overflow-hidden bg-[var(--color-background)] md:static ${
          vm.importPos.importPositionMode ? 'cursor-crosshair' : ''
        }`}
      >
        {!vm.presentation.isActive && (
          <EditorToolbarLayer
            canvasId={canvasId}
            saveNow={vm.autoSave.saveNow}
            openDialog={vm.openDialog}
            closeDialog={vm.closeDialog}
            dialogs={vm.dialogs}
            autoSaveBlocked={vm.autoSave.autoSaveBlocked}
            isGuestMode={vm.isGuestMode}
            isMeetingActive={vm.meeting.isMeetingActive}
            isAgendaVisible={agendaVisible}
            isMeetingEndDialogOpen={vm.meeting.isMeetingEndDialogOpen}
            setIsMeetingEndDialogOpen={vm.meeting.setIsMeetingEndDialogOpen}
            meetingNodesCreated={vm.meeting.meetingNodesCreated + agenda.canvasNodeCount}
            agendaRevision={agenda.committedRevision}
            handleMeetingStart={vm.meeting.handleMeetingStart}
            sttConnectionState={vm.meeting.isMeetingActive ? vm.meeting.sttConnectionState : undefined}
            isSttConnecting={vm.meeting.isSttConnecting}
            onFitView={() => vm.canvas.fitView({ duration: 400 })}
            participants={vm.collab.participants}
            handleParticipantClick={vm.collab.handleParticipantClick}
            toolMode={vm.gestures.toolMode}
            setToolMode={vm.gestures.setToolMode}
            onPresent={vm.presentation.start}
          />
        )}

        <div className="flex min-h-0 flex-1">
          <OutlinePanel isOpen={vm.dialogs.outline} onClose={() => vm.closeDialog('outline')} />

          {vm.meeting.belongsToCanvas && !isMobile && <MeetingPanel isAgendaVisible={agendaVisible || agenda.live} />}

          <MeetingHistoryPanel
            canvasId={canvasId}
            isOpen={vm.dialogs.meetingHistory}
            onClose={() => vm.closeDialog('meetingHistory')}
          />

          <div
            className="relative flex-1 overflow-hidden touch-none"
            ref={vm.reactFlowWrapper}
            {...(!agendaVisible ? vm.gestures.wrapperHandlers : {})}
          >
            <ResizeSnapContext.Provider value={vm.canvas.resizeSnapCtx}>
              <ReactFlow
                nodes={vm.sizedNodes}
                edges={vm.highlightedEdges}
                onNodesChange={vm.canvas.onNodesChange}
                onEdgesChange={vm.canvas.onEdgesChange}
                onConnect={vm.canvas.onConnect}
                onReconnect={vm.canvas.onReconnect}
                onNodeDragStart={vm.canvas.onNodeDragStart}
                onNodeDrag={vm.canvas.onNodeDrag}
                onNodeDragStop={vm.canvas.onNodeDragStop}
                onDragOver={vm.fileHandling.onDragOver}
                onDrop={vm.onDrop}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                defaultEdgeOptions={defaultEdgeOptions}
                fitView
                fitViewOptions={FIT_VIEW_OPTIONS}
                snapToGrid={vm.canvas.settings.snapToGrid ?? false}
                snapGrid={vm.canvas.snapGrid}
                connectionMode={ConnectionMode.Loose}
                selectionMode={SelectionMode.Partial}
                deleteKeyCode={null}
                selectNodesOnDrag={false}
                selectionOnDrag={vm.gestures.toolMode === 'select'}
                {...vm.gestures.reactFlowDisabledProps}
                panOnScroll
                zoomOnScroll
                minZoom={0.1}
                maxZoom={4}
                nodeDragThreshold={5}
                connectionRadius={25}
                onlyRenderVisibleElements
                elevateEdgesOnSelect={false}
                autoPanOnConnect={false}
                className={`bg-[var(--color-background)]${vm.canvas.selectedNodeIds.length >= 2 ? ' multi-select' : ''}`}
                proOptions={{ hideAttribution: true }}
                onPaneClick={vm.gestures.handlePaneClick}
                onNodeClick={vm.handleNodeClick}
              >
                {agenda.live && (
                  <Panel position="top-left" className={isMobile ? 'sr-only' : 'pointer-events-none'}>
                    <div className="flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-xs">
                      <p role="status" aria-label={tm('agenda.title')}>
                        {agenda.loadError ? tm('agenda.loadError')
                          : agenda.canvasNodeCount ? `${tm('agenda.title')} ${tm('agenda.live')}` : tm('agenda.listening')}
                      </p>
                      {!isMobile && agenda.canvasNodeCount > 0 && (
                        <button type="button" onClick={agenda.focusAgenda} title={tm('agenda.focus')}
                          aria-label={tm('agenda.focus')} className="pointer-events-auto grid h-7 w-7 place-items-center rounded-full hover:bg-[var(--color-hover)]">
                          <Maximize size={14} aria-hidden />
                        </button>
                      )}
                    </div>
                  </Panel>
                )}
                <CanvasPanelOverlays
                  isGridVisible={vm.canvas.isGridVisible}
                  setIsGridVisible={vm.canvas.setIsGridVisible}
                  isMinimapVisible={vm.canvas.isMinimapVisible}
                  setIsMinimapVisible={vm.canvas.setIsMinimapVisible}
                  settings={vm.canvas.settings}
                  updateSettings={vm.canvas.updateSettings}
                  getNodeColor={getNodeColor}
                  selectedNodeIds={vm.canvas.selectedNodeIds}
                  importPositionMode={vm.importPos.importPositionMode}
                  handleCancelImportPosition={vm.importPos.handleCancelImportPosition}
                  isGenerating={vm.ai.isGenerating}
                  generationStep={vm.ai.generationStep}
                  generatedNodes={vm.ai.generatedNodes}
                  cancelGeneration={vm.ai.cancelGeneration}
                  showSuccessToast={vm.ai.showSuccessToast}
                  dialogs={vm.dialogs}
                  closeDialog={vm.closeDialog}
                  toggleDialog={vm.toggleDialog}
                  canvasId={canvasId}
                  snapGuides={[...vm.canvas.snapGuides, ...vm.canvas.resizeGuides]}
                  handleAddNode={vm.canvas.handleAddNode}
                  isPresentationActive={vm.presentation.isActive}
                />
              </ReactFlow>
            </ResizeSnapContext.Provider>

            {agendaVisible && <MeetingAgendaPreview key={agenda.sessionId} agenda={agenda} compact={isMobile} />}

            {!agendaVisible && vm.canvas.selectedNodes.length > 0 && vm.canvas.nodeTypeChangerScreenPos && (
              <NodeTypeChanger
                selectedNodeIds={vm.canvas.selectedNodeIds}
                currentType={vm.canvas.selectedNodes[0]?.type as CanvasNodeType | undefined}
                onChangeType={vm.canvas.handleChangeNodeType}
                screenPosition={vm.canvas.nodeTypeChangerScreenPos}
              />
            )}

            {!agendaVisible && <EditorMobileLayer
              meetingBelongsToCanvas={vm.meeting.belongsToCanvas}
              onFitMeetingAgenda={agenda.live && agenda.canvasNodeCount ? agenda.focusAgenda : undefined}
              isGridVisible={vm.canvas.isGridVisible}
              onToggleGrid={() => {
                const next = !vm.canvas.isGridVisible;
                vm.canvas.setIsGridVisible(next);
                vm.canvas.updateSettings({ gridEnabled: next });
              }}
              isMinimapVisible={vm.canvas.isMinimapVisible}
              onToggleMinimap={() => {
                const next = !vm.canvas.isMinimapVisible;
                vm.canvas.setIsMinimapVisible(next);
                vm.canvas.updateSettings({ showMinimap: next });
              }}
              dialogs={vm.dialogs}
              openDialog={vm.openDialog}
              toggleDialog={vm.toggleDialog}
              setIsCommandPaletteOpen={vm.setIsCommandPaletteOpen}
              handleAddNode={vm.canvas.handleAddNode}
              toolMode={vm.gestures.toolMode}
              setToolMode={vm.gestures.setToolMode}
              nodeTap={vm.gestures.nodeTap}
              setNodeTap={vm.gestures.setNodeTap}
              edgeConnectMode={vm.gestures.edgeConnectMode}
              contextMenu={vm.gestures.contextMenu}
              setContextMenu={vm.gestures.setContextMenu}
              handleNodeContextMenuAction={vm.gestures.handleNodeContextMenuAction}
              getNodeType={(nodeId) =>
                vm.canvas.nodes.find((n) => n.id === nodeId)?.data.type as CanvasNodeType | undefined
              }
              getNodeColor={(nodeId) =>
                vm.canvas.nodes.find((n) => n.id === nodeId)?.data.color as string | undefined
              }
              showOnboarding={vm.gestures.showOnboarding && !vm.suspendOnboarding}
              setShowOnboarding={vm.gestures.setShowOnboarding}
            />}

            {shouldShowEditorAiAssistant({ isGuestMode: vm.isGuestMode }) && (
              <AIChatPanel canvasId={canvasId} />
            )}

            <EditorDialogLayer
              mobileOnboardingOpen={vm.gestures.showOnboarding}
              suspendOnboarding={vm.suspendOnboarding}
              canvasId={canvasId}
              canvasName={vm.canvas.canvasName}
              dialogs={vm.dialogs}
              openDialog={vm.openDialog}
              closeDialog={vm.closeDialog}
              toggleDialog={vm.toggleDialog}
              historyToast={vm.historyToast.historyToast}
              isCommandPaletteOpen={vm.isCommandPaletteOpen}
              setIsCommandPaletteOpen={vm.setIsCommandPaletteOpen}
              isSearchOpen={vm.isSearchOpen}
              setIsSearchOpen={vm.setIsSearchOpen}
              isDraggingFile={vm.fileHandling.isDraggingFile}
              uploadToast={vm.fileHandling.uploadToast}
              settings={vm.canvas.settings}
              handleSettingsSave={vm.handleSettingsSave}
              handleExportComplete={vm.handleExportComplete}
              handleImportComplete={vm.importPos.handleImportComplete}
              handleSelectImportPosition={vm.importPos.handleSelectImportPosition}
              importPosition={vm.importPos.importPosition}
              handleAddNode={vm.canvas.handleAddNode}
              participants={vm.collab.participants}
              selectedNodeIds={vm.canvas.selectedNodeIds}
              onNavigateHome={() => vm.navigate('/')}
              onFitView={() => vm.canvas.fitView({ padding: 0.2, duration: 300, maxZoom: 1 })}
              isGridVisible={vm.canvas.isGridVisible}
              onToggleGrid={() => {
                const next = !vm.canvas.isGridVisible;
                vm.canvas.setIsGridVisible(next);
                vm.canvas.updateSettings({ gridEnabled: next });
              }}
              handleCommandPaletteUndo={vm.historyToast.handleCommandPaletteUndo}
              handleCommandPaletteRedo={vm.historyToast.handleCommandPaletteRedo}
              saveNow={vm.autoSave.saveNow}
            />

            {vm.presentation.isActive && (
              <PresentationOverlay
                currentIndex={vm.presentation.currentIndex}
                totalSlides={vm.presentation.totalSlides}
                onNext={vm.presentation.next}
                onPrev={vm.presentation.prev}
                onExit={vm.presentation.exit}
              />
            )}
          </div>

          {vm.meeting.belongsToCanvas && (
            <MeetingControls
              isMobile={isMobile}
              canvasRef={vm.reactFlowWrapper}
              showDesktopControls={vm.meeting.isMeetingActive && !vm.ai.isGenerating}
              isAgendaVisible={agendaVisible || agenda.live}
              showAudioIssue={vm.meeting.sttConnectionState === 'disconnected' || vm.meeting.sttConnectionState === 'reconnecting'}
              sessionId={vm.meeting.sessionId ?? undefined}
              onPause={vm.meeting.handleMeetingPause}
              onResume={vm.meeting.handleMeetingResume}
              onEnd={vm.meeting.handleMeetingEnd}
            />
          )}

          <MeetingFlowPanel
            node={vm.meetingFlowNode}
            onClose={() => vm.setMeetingFlowNode(null)}
          />

          {/* #1277: DevDrawer — production에서 lazy import 제거 → 0바이트 */}
          {DevDrawerLazy && (
            <Suspense fallback={null}>
              <DevDrawerLazy />
            </Suspense>
          )}
        </div>
      </div>
      {vm.isGuestMode && (
        <Helmet>
          <meta name="robots" content="noindex,nofollow" />
        </Helmet>
      )}
      </MeetingSpeakerProvider>
    </NodeTypesProvider>
  );
}

/**
 * Canvas Editor page
 * Wraps the inner editor with ReactFlowProvider for proper context
 */
export default function Editor() {
  return (
    <ReactFlowProvider>
      <ErrorBoundary title="Canvas crashed" showHomeLink onError={reportReactError}>
        <CanvasEditorInner />
      </ErrorBoundary>
    </ReactFlowProvider>
  );
}
