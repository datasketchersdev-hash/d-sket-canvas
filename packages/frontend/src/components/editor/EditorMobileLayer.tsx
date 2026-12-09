import { useTranslation } from 'react-i18next';
import { ToastCard } from '@d-sket/design-system';
import { Link2 } from 'lucide-react';

import MobileUtilityBar from '@/components/canvas/MobileUtilityBar';
import MobileNodeBar from '@/components/canvas/MobileNodeBar';
import { useChatVM } from '@/hooks/mvvm/useChatVM';
import { useMeetingPanelControls } from '@/hooks/mvvm/useMeetingStateVM';
import { NodeTapIndicator } from '@/components/canvas/NodeTapIndicator';
import { MobileGestureOnboarding } from '@/components/canvas/MobileGestureOnboarding';
import { NodeContextMenu, type NodeContextMenuAction } from '@/components/canvas/NodeContextMenu';
import type { CanvasNodeType } from '@/types';
import type { ToolMode } from '@/hooks/useCanvasGestures';
import type { DialogState } from '@/hooks/useCanvasDialogs';
import { CanvasLocalToast } from './CanvasLocalToast';

export interface EditorMobileLayerProps {
  meetingBelongsToCanvas: boolean;
  // Grid
  isGridVisible: boolean;
  onToggleGrid: () => void;

  // Minimap
  isMinimapVisible: boolean;
  onToggleMinimap: () => void;
  onFitMeetingAgenda?: () => void;

  // Dialogs
  dialogs: DialogState;
  openDialog: (name: keyof DialogState) => void;
  toggleDialog: (name: keyof DialogState) => void;

  // Command palette / search
  setIsCommandPaletteOpen: (open: boolean) => void;

  // Node addition
  handleAddNode: (type: CanvasNodeType, position?: { x: number; y: number }) => void;

  // Tool mode
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;

  // Node tap indicator state
  nodeTap: { nodeId: string; position: { x: number; y: number } } | null;
  setNodeTap: (tap: { nodeId: string; position: { x: number; y: number } } | null) => void;

  // Edge connect mode
  edgeConnectMode: string | null;

  // Context menu
  contextMenu: { nodeId: string; position: { x: number; y: number } } | null;
  setContextMenu: (menu: { nodeId: string; position: { x: number; y: number } } | null) => void;
  handleNodeContextMenuAction: (action: NodeContextMenuAction) => void;

  // Current node types & color (for context menu)
  getNodeType: (nodeId: string) => CanvasNodeType | undefined;
  getNodeColor: (nodeId: string) => string | undefined;

  // Onboarding
  showOnboarding: boolean;
  setShowOnboarding: (show: boolean) => void;
}

export function EditorMobileLayer({
  meetingBelongsToCanvas,
  isGridVisible,
  onToggleGrid,
  isMinimapVisible,
  onToggleMinimap,
  onFitMeetingAgenda,
  dialogs,
  openDialog,
  toggleDialog,
  setIsCommandPaletteOpen,
  handleAddNode,
  toolMode,
  setToolMode,
  nodeTap,
  setNodeTap,
  edgeConnectMode,
  contextMenu,
  setContextMenu,
  handleNodeContextMenuAction,
  getNodeType,
  getNodeColor,
  showOnboarding,
  setShowOnboarding,
}: EditorMobileLayerProps) {
  const { t } = useTranslation('editor');
  // #1114: hide MobileNodeBar when any mobile bottom-sheet panel is open
  const { isOpen: isChatOpen } = useChatVM();
  const { isPanelOpen: isMeetingPanelOpen, togglePanel: toggleMeetingPanel } = useMeetingPanelControls();
  const anyMobilePanelOpen = dialogs.outline || dialogs.comment || dialogs.meeting || isChatOpen;

  return (
    <>
      {/* MOBILE-UX-001-v2: compact top-right utility bar (grid/FitView/search/comment/share/mic/more) */}
      {/* #354: onImport + onExport — exposed via more (⋯) dropdown */}
      <MobileUtilityBar
        isGridVisible={isGridVisible}
        onToggleGrid={onToggleGrid}
        isMinimapVisible={isMinimapVisible}
        onToggleMinimap={onToggleMinimap}
        onFitMeetingAgenda={onFitMeetingAgenda}
        onCommandPalette={() => setIsCommandPaletteOpen(true)}
        onToggleComment={() => toggleDialog('comment')}
        commentActive={dialogs.comment}
        onShare={() => openDialog('share')}
        onMeeting={() => openDialog('meeting')}
        onToggleMeetingPanel={meetingBelongsToCanvas ? toggleMeetingPanel : undefined}
        meetingPanelOpen={isMeetingPanelOpen}
        onImport={() => openDialog('import')}
        onExport={() => openDialog('export')}
        onSettings={() => openDialog('settings')}
        onToggleOutline={() => toggleDialog('outline')}
        outlineActive={dialogs.outline}
      />

      {/* MOBILE-UX-001-v2: bottom node add bar (Undo/Redo/Select built-in) */}
      {/* #1114: hidden when any mobile bottom-sheet panel is open */}
      {!(meetingBelongsToCanvas && isMeetingPanelOpen) && (
        <MobileNodeBar
          onAddNode={handleAddNode}
          toolMode={toolMode}
          onToolModeChange={setToolMode}
          hidden={anyMobilePanelOpen}
        />
      )}

      {/* MOBILE-UX-002: node tap ⋯ icon (NodeTapIndicator) */}
      {nodeTap && (
        <NodeTapIndicator
          nodeId={nodeTap.nodeId}
          position={nodeTap.position}
          onOpenMenu={(nodeId, position) => {
            setNodeTap(null);
            setContextMenu({ nodeId, position });
          }}
          onDismiss={() => setNodeTap(null)}
        />
      )}

      {/* MOBILE-UX-002: edge connect mode indicator (after long-press) */}
      {edgeConnectMode && (
        <CanvasLocalToast>
          <ToastCard
            title={t('connection.tapToConnect')}
            leadingIcon={<Link2 className="h-4 w-4 text-primary-500" />}
            role="status"
            className="pointer-events-none sm:hidden"
          />
        </CanvasLocalToast>
      )}

      {/* Phase 2: node context menu (after ⋯ tap) */}
      {contextMenu && (
        <NodeContextMenu
          isOpen={true}
          position={contextMenu.position}
          nodeId={contextMenu.nodeId}
          currentNodeType={getNodeType(contextMenu.nodeId)}
          currentColor={getNodeColor(contextMenu.nodeId)}
          onClose={() => setContextMenu(null)}
          onAction={handleNodeContextMenuAction}
        />
      )}

      {/* Phase 2: first mobile access onboarding (sm:hidden, shown once via localStorage) */}
      {showOnboarding && (
        <MobileGestureOnboarding
          onDismiss={() => setShowOnboarding(false)}
        />
      )}
    </>
  );
}
