/**
 * useEditor — #1155-3 MVVM ViewModel
 *
 * CanvasEditorInner 컴포넌트의 모든 orchestration 로직 캡슐화:
 * - UI state: isCommandPaletteOpen, isSearchOpen, meetingFlowNode
 * - canvasId 유효성 검증 (isValidCanvasId)
 * - 모든 도메인 훅 조합 (canvas/collab/autoSave/gestures 등)
 * - 복합 콜백: handleNodeClick, onDrop, handleSettingsSave, handleExportComplete
 * - 파생값: isAnyModalOpen, sizedNodes, highlightedEdges, displayNodes
 * - Page title effect, body scroll effect
 *
 * View(Editor.tsx CanvasEditorInner)는 이 훅 결과만 소비.
 */

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type * as React from 'react';
import { useLocation, useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Node } from '@xyflow/react';

import { useEditorCanvas } from '@/hooks/useEditorCanvas';
import { useEditorCollaboration } from '@/hooks/useEditorCollaboration';
import { useEditorAutoSave } from '@/hooks/useEditorAutoSave';
import { useEditorGestures } from '@/hooks/useEditorGestures';
import { usePresentationMode } from '@/hooks/usePresentationMode';
import { useMeetingSession } from '@/hooks/useMeetingSession';
import { useAIGeneration } from '@/hooks/useAIGeneration';
import { useProgressiveNodes } from '@/hooks/useProgressiveNodes';
import { useOneHopHighlight } from '@/hooks/useOneHopHighlight';
import { useMentionNodeSizing } from '@/hooks/useMentionNodeSizing';
import { useImportPosition } from '@/hooks/useImportPosition';
import { useHistoryToast } from '@/hooks/useHistoryToast';
import { useCanvasFileHandling } from '@/hooks/useCanvasFileHandling';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useDevDrawer } from '@/hooks/useDevDrawer';
import { useSystemClipboard } from '@/hooks/useSystemClipboard';
import { useCanvasDialogs } from '@/hooks/useCanvasDialogs';
import { defaultNodeConfig } from '@/components/canvas/nodes';
import type { CanvasNode, CanvasSettings } from '@/types';
import { loggers } from '@/lib/logger';
import { GUEST_CANVAS_ID, GUEST_CANVAS_MAX_NODES, isGuestCanvasId } from '@/lib/guestCanvas';
import { toast } from '@/hooks/mvvm/useToastVM';
import { getCanvasState } from '@/hooks/mvvm/useCanvasVM';

const editorLog = loggers.editor;

// ── Pure helper (exported for unit testing) ───────────────────────────────────

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidCanvasId(id: string | undefined): id is string {
  return isGuestCanvasId(id) || (typeof id === 'string' && UUID_REGEX.test(id));
}

// ── Hook result type ──────────────────────────────────────────────────────────

export interface UseEditorResult {
  // Routing
  canvasId: string | undefined;
  isGuestMode: boolean;
  navigate: ReturnType<typeof useNavigate>;

  // UI state
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (v: boolean) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (v: boolean) => void;
  meetingFlowNode: CanvasNode | null;
  setMeetingFlowNode: (node: CanvasNode | null) => void;

  // Dialogs
  dialogs: ReturnType<typeof useCanvasDialogs>['dialogs'];
  openDialog: ReturnType<typeof useCanvasDialogs>['open'];
  closeDialog: ReturnType<typeof useCanvasDialogs>['close'];
  toggleDialog: ReturnType<typeof useCanvasDialogs>['toggle'];

  // Domain hooks
  canvas: ReturnType<typeof useEditorCanvas>;
  collab: ReturnType<typeof useEditorCollaboration>;
  autoSave: ReturnType<typeof useEditorAutoSave>;
  gestures: ReturnType<typeof useEditorGestures>;
  presentation: ReturnType<typeof usePresentationMode>;
  meeting: ReturnType<typeof useMeetingSession>;
  ai: ReturnType<typeof useAIGeneration>;
  historyToast: ReturnType<typeof useHistoryToast>;
  fileHandling: ReturnType<typeof useCanvasFileHandling>;
  importPos: ReturnType<typeof useImportPosition>;

  // Derived display state
  sizedNodes: ReturnType<typeof useMentionNodeSizing>;
  highlightedEdges: ReturnType<typeof useOneHopHighlight>['edges'];
  isAnyModalOpen: boolean;
  suspendOnboarding: boolean;

  // Composite callbacks
  handleNodeClick: (event: React.MouseEvent, node: Node) => void;
  onDrop: (event: React.DragEvent) => Promise<void>;
  handleSettingsSave: (name: string, settings: CanvasSettings) => Promise<void>;
  handleExportComplete: (url: string, filename: string) => void;

  // Ref
  reactFlowWrapper: React.RefObject<HTMLDivElement>;

  // #1277: DevDrawer
  devDrawer: ReturnType<typeof useDevDrawer>;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useEditor(): UseEditorResult {
  const { t } = useTranslation('editor');
  const location = useLocation();
  const { canvasId: routeCanvasId } = useParams<{ canvasId: string }>();
  const canvasId = routeCanvasId ?? (location.pathname === '/canvas/guest' ? GUEST_CANVAS_ID : undefined);
  const isGuestMode = isGuestCanvasId(canvasId);
  const serverCanvasId = isGuestMode ? undefined : canvasId;
  const openBetaMeeting = location.state?.openBetaMeeting === true;
  const navigate = useNavigate();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  // ── UI state ──────────────────────────────────────────────────────────────

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [meetingFlowNode, setMeetingFlowNode] = useState<CanvasNode | null>(null);
  const {
    dialogs,
    open: openDialog,
    close: closeDialog,
    toggle: toggleDialog,
  } = useCanvasDialogs();

  // ── Domain hooks ──────────────────────────────────────────────────────────

  const canvas = useEditorCanvas(canvasId);

  const showGuestNodeLimit = useCallback(() => {
    toast.warning(
      t('guest.nodeLimitTitle'),
      t('guest.nodeLimitMessage', { count: GUEST_CANVAS_MAX_NODES })
    );
  }, [t]);

  const guardedAddNode = useCallback(
    (...args: Parameters<typeof canvas.addNode>) => {
      if (isGuestMode && canvas.nodes.length >= GUEST_CANVAS_MAX_NODES) {
        showGuestNodeLimit();
        return '';
      }
      return canvas.addNode(...args);
    },
    [canvas, isGuestMode, showGuestNodeLimit]
  );

  const guardedHandleAddNode = useCallback(
    (...args: Parameters<typeof canvas.handleAddNode>) => {
      if (isGuestMode && canvas.nodes.length >= GUEST_CANVAS_MAX_NODES) {
        showGuestNodeLimit();
        return;
      }
      return canvas.handleAddNode(...args);
    },
    [canvas, isGuestMode, showGuestNodeLimit]
  );

  const collab = useEditorCollaboration({
    canvasId: serverCanvasId,
    selectedNodeIds: canvas.selectedNodeIds,
    reactFlowWrapperRef: reactFlowWrapper,
  });

  const autoSave = useEditorAutoSave({
    canvasId,
    isGuestMode,
    disconnectWs: collab.disconnectWs,
  });

  const historyToast = useHistoryToast();

  const fileHandling = useCanvasFileHandling(serverCanvasId, guardedAddNode, defaultNodeConfig);

  const meeting = useMeetingSession({
    canvasId: serverCanvasId,
    wsSocket: collab.wsSocket,
    emitWs: collab.emitWs,
    addNode: guardedAddNode,
    setCenter: canvas.setCenter,
  });

  const handledBetaMeetingIntent = useRef<string>();
  useEffect(() => {
    if (!serverCanvasId || canvas.isLoading || canvas.error || !openBetaMeeting) return;
    if (getCanvasState().canvasId !== serverCanvasId) return;
    if (handledBetaMeetingIntent.current === location.key) return;

    handledBetaMeetingIntent.current = location.key;
    const nextState = { ...location.state };
    delete nextState.openBetaMeeting;
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      replace: true,
      state: nextState,
    });
    if (!meeting.isMeetingActive) openDialog('meeting');
  }, [serverCanvasId, canvas.isLoading, canvas.error, openBetaMeeting, location, navigate, meeting.isMeetingActive, openDialog]);

  const suspendOnboarding = openBetaMeeting || dialogs.meeting || meeting.isMeetingActive || meeting.isMeetingEndDialogOpen;

  const ai = useAIGeneration({
    nodes: canvas.nodes,
    edges: canvas.edges,
    addNode: guardedAddNode,
    addEdge: canvas.addEdge,
    fitView: canvas.fitView,
    closeDialog,
    updateSettings: canvas.updateSettings,
  });

  const progressiveDisplayNodes = useProgressiveNodes(ai.displayNodes, ai.isGenerating);

  const { nodes: highlightedNodes, edges: highlightedEdges } = useOneHopHighlight(
    progressiveDisplayNodes,
    ai.displayEdges,
    canvas.selectedNodeIds
  );

  const sizedNodes = useMentionNodeSizing(highlightedNodes);

  const importPos = useImportPosition({
    canvasId: serverCanvasId,
    fitView: canvas.fitView,
    screenToFlowPosition: canvas.screenToFlowPosition,
    onImportDialogOpen: () => openDialog('import'),
    onImportDialogClose: () => closeDialog('import'),
  });

  const gestures = useEditorGestures({
    addNode: guardedAddNode,
    duplicateNodes: canvas.duplicateNodes,
    deleteNodes: canvas.deleteNodes,
    onConnect: canvas.onConnect,
    handleChangeNodeType: canvas.handleChangeNodeType,
    handleMouseMove: collab.handleMouseMove,
    onDragLeave: fileHandling.onDragLeave,
    handleCanvasClickForPosition: importPos.handleCanvasClickForPosition,
    gestureMouseMoveRef: collab.gestureMouseMoveRef,
  });

  useSystemClipboard({
    addNode: guardedAddNode,
    screenToFlowPosition: canvas.screenToFlowPosition,
  });

  const presentation = usePresentationMode(canvas.nodes, canvas.setCenter, reactFlowWrapper);

  // ── Derived ───────────────────────────────────────────────────────────────

  const isAnyModalOpen =
    isCommandPaletteOpen || isSearchOpen || Object.values(dialogs).some(Boolean);

  // ── DevDrawer (#1277) ─────────────────────────────────────────────────────

  const devDrawer = useDevDrawer();

  // ── Keyboard shortcuts ────────────────────────────────────────────────────

  useKeyboardShortcuts({
    enabled: !isAnyModalOpen && !presentation.isActive,
    onAddNode: guardedHandleAddNode,
    onSave: autoSave.saveNow,
    onDuplicate: canvas.handleDuplicate,
    onSelectAll: canvas.selectAll,
    onCopy: canvas.handleCopy,
    onPaste: canvas.handlePaste,
    onCut: canvas.handleCut,
    onUndo: historyToast.handleUndo,
    onRedo: historyToast.handleRedo,
    onCommandPalette: () => setIsCommandPaletteOpen(true),
    onSearch: () => setIsSearchOpen(true),
    onDevDrawer: devDrawer.toggle,
  });

  // ── Page effects ──────────────────────────────────────────────────────────

  useEffect(() => {
    const appName = t('common:appName');
    document.title = canvas.canvasName ? `${canvas.canvasName} — ${appName}` : appName;
    return () => {
      document.title = appName;
    };
  }, [canvas.canvasName, t]);

  useEffect(() => {
    window.scrollTo(0, 0);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // ── Composite callbacks ───────────────────────────────────────────────────

  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      gestures.onNodeClick(event, node);
      const canvasNode = node as CanvasNode;
      if ((canvasNode.data.mentionCount ?? 0) > 0) {
        setMeetingFlowNode((prev) => (prev?.id === canvasNode.id ? null : canvasNode));
      }
    },
    [gestures]
  );

  const onDrop = useCallback(
    async (event: React.DragEvent) => {
      await fileHandling.onDrop(event, canvas.screenToFlowPosition, guardedHandleAddNode);
    },
    [fileHandling, canvas.screenToFlowPosition, guardedHandleAddNode]
  );

  const handleSettingsSave = useCallback(
    async (name: string, newSettings: CanvasSettings) => {
      canvas.setCanvasName(name);
      canvas.updateSettings(newSettings);
      canvas.setIsGridVisible(newSettings.gridEnabled ?? true);
      if (newSettings.showMinimap !== undefined) {
        canvas.setIsMinimapVisible(newSettings.showMinimap);
      }
      await autoSave.saveNow();
    },
    [canvas, autoSave]
  );

  const handleExportComplete = useCallback((url: string, filename: string) => {
    editorLog.info('Export completed:', filename, url);
  }, []);

  const guardedCanvas = useMemo(
    () => ({
      ...canvas,
      addNode: guardedAddNode,
      handleAddNode: guardedHandleAddNode,
    }),
    [canvas, guardedAddNode, guardedHandleAddNode]
  );

  return {
    canvasId,
    isGuestMode,
    navigate,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    isSearchOpen,
    setIsSearchOpen,
    meetingFlowNode,
    setMeetingFlowNode,
    dialogs,
    openDialog,
    closeDialog,
    toggleDialog,
    canvas: guardedCanvas,
    collab,
    autoSave,
    gestures,
    presentation,
    meeting,
    ai,
    historyToast,
    fileHandling,
    importPos,
    sizedNodes,
    highlightedEdges,
    isAnyModalOpen,
    suspendOnboarding,
    handleNodeClick,
    onDrop,
    handleSettingsSave,
    handleExportComplete,
    reactFlowWrapper,
    devDrawer,
  };
}
