/**
 * useEditor Unit Tests — #1155-3 MVVM TDD
 *
 * 검증 목록:
 * 1. isValidCanvasId — 유효한 UUID → true
 * 2. isValidCanvasId — 잘못된 UUID → false
 * 3. isAnyModalOpen — 모달 없을 때 false
 * 4. isAnyModalOpen — commandPalette 열릴 때 true
 * 5. isAnyModalOpen — dialogs에 열린 항목 있을 때 true
 * 6. handleNodeClick — gestures.onNodeClick 호출
 * 7. handleNodeClick — mentionCount > 0 && 다른 노드 → meetingFlowNode 설정
 * 8. handleNodeClick — 같은 노드 재클릭 → meetingFlowNode null (토글 off)
 * 9. handleNodeClick — mentionCount === 0 → meetingFlowNode 변경 없음
 * 10. meetingFlowNode 초기값 null
 * 11. isCommandPaletteOpen 초기값 false
 * 12. isSearchOpen 초기값 false
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import type { Node } from '@xyflow/react';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockCanvasId = '550e8400-e29b-41d4-a716-446655440001';
const mockNavigate = vi.fn();
const mockEditorCanvasHandleAddNode = vi.fn();
let mockEditorCanvasNodes: Node[] = [];
let mockLocationState: { openBetaMeeting: boolean } | null = null;
const mockMeetingVisibility = { isMeetingActive: false, isMeetingEndDialogOpen: false };

vi.mock('react-router-dom', () => ({
  useParams: vi.fn(() => ({ canvasId: mockCanvasId })),
  useNavigate: vi.fn(() => mockNavigate),
  useLocation: vi.fn(() => ({ pathname: `/canvas/${mockCanvasId}`, state: mockLocationState })),
}));

vi.mock('react-i18next', async (importOriginal) => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importOriginal<typeof import()> 패턴
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: vi.fn(() => ({ t: (k: string) => k })),
  };
});

const mockDialogs = { outline: false, meetingHistory: false, settings: false, import: false };
const mockOpenDialog = vi.fn();
const mockCloseDialog = vi.fn();
const mockToggleDialog = vi.fn();

vi.mock('@/hooks/useCanvasDialogs', () => ({
  useCanvasDialogs: vi.fn(() => ({
    dialogs: mockDialogs,
    open: mockOpenDialog,
    close: mockCloseDialog,
    toggle: mockToggleDialog,
  })),
}));

const mockGesturesOnNodeClick = vi.fn();

vi.mock('@/hooks/useEditorCanvas', () => ({
  useEditorCanvas: vi.fn(() => ({
    nodes: mockEditorCanvasNodes,
    edges: [],
    settings: {},
    snapGrid: [16, 16],
    snapGuides: [],
    resizeGuides: [],
    isLoading: false,
    error: null,
    canvasName: 'Test Canvas',
    isGridVisible: true,
    isMinimapVisible: true,
    selectedNodeIds: [],
    selectedNodes: [],
    nodeTypeChangerScreenPos: null,
    resizeSnapCtx: {},
    fitView: vi.fn(),
    screenToFlowPosition: vi.fn(),
    addNode: vi.fn(),
    addEdge: vi.fn(),
    updateNode: vi.fn(),
    updateEdge: vi.fn(),
    deleteNode: vi.fn(),
    handleAddNode: mockEditorCanvasHandleAddNode,
    handleDuplicate: vi.fn(),
    duplicateNodes: vi.fn(),
    deleteNodes: vi.fn(),
    selectAll: vi.fn(),
    handleCopy: vi.fn(),
    handlePaste: vi.fn(),
    handleCut: vi.fn(),
    handleChangeNodeType: vi.fn(),
    onConnect: vi.fn(),
    onReconnect: vi.fn(),
    onNodesChange: vi.fn(),
    onEdgesChange: vi.fn(),
    onNodeDragStart: vi.fn(),
    onNodeDrag: vi.fn(),
    onNodeDragStop: vi.fn(),
    updateSettings: vi.fn(),
    setCanvasName: vi.fn(),
    setIsGridVisible: vi.fn(),
    setIsMinimapVisible: vi.fn(),
    setCenter: vi.fn(),
  })),
}));

vi.mock('@/hooks/useEditorCollaboration', () => ({
  useEditorCollaboration: vi.fn(() => ({
    wsSocket: null,
    emitWs: vi.fn(),
    disconnectWs: vi.fn(),
    participants: [],
    handleMouseMove: vi.fn(),
    handleParticipantClick: vi.fn(),
    gestureMouseMoveRef: { current: null },
  })),
}));

vi.mock('@/hooks/useEditorAutoSave', () => ({
  useEditorAutoSave: vi.fn(() => ({ saveNow: vi.fn(), autoSaveBlocked: false })),
}));

vi.mock('@/hooks/useHistoryToast', () => ({
  useHistoryToast: vi.fn(() => ({
    historyToast: null,
    handleUndo: vi.fn(),
    handleRedo: vi.fn(),
    handleCommandPaletteUndo: vi.fn(),
    handleCommandPaletteRedo: vi.fn(),
  })),
}));

vi.mock('@/hooks/useCanvasFileHandling', () => ({
  useCanvasFileHandling: vi.fn(() => ({
    isDraggingFile: false,
    uploadToast: null,
    onDragOver: vi.fn(),
    onDragLeave: vi.fn(),
    onDrop: vi.fn(),
  })),
}));

vi.mock('@/hooks/useMeetingSession', () => ({
  useMeetingSession: vi.fn(() => ({
    ...mockMeetingVisibility,
    setIsMeetingEndDialogOpen: vi.fn(),
    meetingNodesCreated: 0,
    handleMeetingStart: vi.fn(),
    handleMeetingPause: vi.fn(),
    handleMeetingResume: vi.fn(),
    handleMeetingEnd: vi.fn(),
  })),
}));

vi.mock('@/hooks/useAIGeneration', () => ({
  useAIGeneration: vi.fn(() => ({
    isGenerating: false,
    isUpgradeRequired: false,
    generationStep: null,
    generatedNodes: [],
    cancelGeneration: vi.fn(),
    clearGeneration: vi.fn(),
    displayNodes: [],
    displayEdges: [],
    showSuccessToast: false,
  })),
}));

vi.mock('@/hooks/useProgressiveNodes', () => ({
  useProgressiveNodes: vi.fn((nodes: unknown[]) => nodes),
}));

vi.mock('@/hooks/useOneHopHighlight', () => ({
  useOneHopHighlight: vi.fn((nodes: unknown[], edges: unknown[]) => ({ nodes, edges })),
}));

vi.mock('@/hooks/useMentionNodeSizing', () => ({
  useMentionNodeSizing: vi.fn((nodes: unknown[]) => nodes),
}));

vi.mock('@/hooks/useImportPosition', () => ({
  useImportPosition: vi.fn(() => ({
    importPositionMode: false,
    importPosition: null,
    handleSelectImportPosition: vi.fn(),
    handleCancelImportPosition: vi.fn(),
    handleCanvasClickForPosition: vi.fn(),
    handleImportComplete: vi.fn(),
  })),
}));

vi.mock('@/hooks/useEditorGestures', () => ({
  useEditorGestures: vi.fn(() => ({
    toolMode: 'default',
    setToolMode: vi.fn(),
    nodeTap: null,
    setNodeTap: vi.fn(),
    edgeConnectMode: false,
    contextMenu: null,
    setContextMenu: vi.fn(),
    handleNodeContextMenuAction: vi.fn(),
    handlePaneClick: vi.fn(),
    showOnboarding: false,
    setShowOnboarding: vi.fn(),
    wrapperHandlers: {},
    reactFlowDisabledProps: {},
    onNodeClick: mockGesturesOnNodeClick,
  })),
}));

vi.mock('@/hooks/useSystemClipboard', () => ({
  useSystemClipboard: vi.fn(),
}));

vi.mock('@/components/canvas/nodes', () => ({
  nodeTypes: {},
  defaultNodeConfig: { type: 'text', position: { x: 0, y: 0 }, data: {} },
}));

vi.mock('@/hooks/usePresentationMode', () => ({
  usePresentationMode: vi.fn(() => ({
    isActive: false,
    currentIndex: 0,
    totalSlides: 0,
    start: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    exit: vi.fn(),
  })),
}));

vi.mock('@/hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: vi.fn(),
}));

// ── Import after mocks ───────────────────────────────────────────────────────

import { useParams } from 'react-router-dom';
import { useEditor, isValidCanvasId } from '../useEditor';
import { useCanvasDialogs } from '@/hooks/useCanvasDialogs';
import { useEditorAutoSave } from '@/hooks/useEditorAutoSave';
import { useEditorCollaboration } from '@/hooks/useEditorCollaboration';
import { useCanvasFileHandling } from '@/hooks/useCanvasFileHandling';
import { useMeetingSession } from '@/hooks/useMeetingSession';

// ── Tests ────────────────────────────────────────────────────────────────────

describe('isValidCanvasId (pure)', () => {
  it('1. 유효한 UUID → true', () => {
    expect(isValidCanvasId('550e8400-e29b-41d4-a716-446655440001')).toBe(true);
  });
  it('2. 잘못된 UUID → false', () => {
    expect(isValidCanvasId('not-a-uuid')).toBe(false);
    expect(isValidCanvasId('')).toBe(false);
    expect(isValidCanvasId(undefined)).toBe(false);
  });

  it('13. guest route id → true', () => {
    expect(isValidCanvasId('guest')).toBe(true);
  });
});

describe('useEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEditorCanvasNodes = [];
    mockLocationState = null;
    mockMeetingVisibility.isMeetingActive = false;
    mockMeetingVisibility.isMeetingEndDialogOpen = false;
    vi.mocked(useParams).mockReturnValue({ canvasId: mockCanvasId });
    (useCanvasDialogs as ReturnType<typeof vi.fn>).mockReturnValue({
      dialogs: { outline: false, meetingHistory: false, settings: false, import: false },
      open: mockOpenDialog,
      close: mockCloseDialog,
      toggle: mockToggleDialog,
    });
  });

  it('10. meetingFlowNode 초기값 null', () => {
    const { result } = renderHook(() => useEditor());
    expect(result.current.meetingFlowNode).toBeNull();
  });

  it('11. isCommandPaletteOpen 초기값 false', () => {
    const { result } = renderHook(() => useEditor());
    expect(result.current.isCommandPaletteOpen).toBe(false);
  });

  it('12. isSearchOpen 초기값 false', () => {
    const { result } = renderHook(() => useEditor());
    expect(result.current.isSearchOpen).toBe(false);
  });

  it('13. guest mode keeps local canvas id but disables server-backed hooks', () => {
    vi.mocked(useParams).mockReturnValue({ canvasId: 'guest' });

    const { result } = renderHook(() => useEditor());

    expect(result.current.canvasId).toBe('guest');
    expect(result.current.isGuestMode).toBe(true);
    expect(useEditorAutoSave).toHaveBeenCalledWith(
      expect.objectContaining({ canvasId: 'guest', isGuestMode: true })
    );
    expect(useEditorCollaboration).toHaveBeenCalledWith(
      expect.objectContaining({ canvasId: undefined })
    );
    expect(useCanvasFileHandling).toHaveBeenCalledWith(
      undefined,
      expect.any(Function),
      expect.any(Object)
    );
    expect(useMeetingSession).toHaveBeenCalledWith(
      expect.objectContaining({ canvasId: undefined })
    );
  });

  it('14. guest mode blocks add-node actions after the local node limit', () => {
    vi.mocked(useParams).mockReturnValue({ canvasId: 'guest' });
    mockEditorCanvasNodes = Array.from(
      { length: 50 },
      (_, index) =>
        ({
          id: `node-${index}`,
          type: 'text',
          position: { x: index, y: index },
          data: { type: 'text' },
        }) as Node
    );

    const { result } = renderHook(() => useEditor());

    act(() => {
      result.current.canvas.handleAddNode('text');
    });

    expect(mockEditorCanvasHandleAddNode).not.toHaveBeenCalled();
  });

  it('3. isAnyModalOpen — 모달 없을 때 false', () => {
    const { result } = renderHook(() => useEditor());
    expect(result.current.isAnyModalOpen).toBe(false);
  });

  it('suspends onboarding from beta entry through meeting end and resumes it afterward', () => {
    mockLocationState = { openBetaMeeting: true };
    const { result, rerender } = renderHook(() => useEditor());
    expect(result.current).toHaveProperty('suspendOnboarding', true);

    mockLocationState = null;
    const controls = vi.mocked(useCanvasDialogs)();
    vi.mocked(useCanvasDialogs).mockReturnValue({ ...controls, dialogs: { ...controls.dialogs, meeting: true } });
    rerender();
    expect(result.current).toHaveProperty('suspendOnboarding', true);

    vi.mocked(useCanvasDialogs).mockReturnValue(controls);
    mockMeetingVisibility.isMeetingActive = true;
    rerender();
    expect(result.current).toHaveProperty('suspendOnboarding', true);

    mockMeetingVisibility.isMeetingActive = false;
    mockMeetingVisibility.isMeetingEndDialogOpen = true;
    rerender();
    expect(result.current).toHaveProperty('suspendOnboarding', true);

    mockMeetingVisibility.isMeetingEndDialogOpen = false;
    rerender();
    expect(result.current).toHaveProperty('suspendOnboarding', false);
    expect(localStorage.getItem('onboarding_completed')).toBeNull();
  });

  it('4. isAnyModalOpen — commandPalette 열릴 때 true', () => {
    const { result } = renderHook(() => useEditor());
    act(() => {
      result.current.setIsCommandPaletteOpen(true);
    });
    expect(result.current.isAnyModalOpen).toBe(true);
  });

  it('5. isAnyModalOpen — dialogs에 열린 항목 있을 때 true', () => {
    (useCanvasDialogs as ReturnType<typeof vi.fn>).mockReturnValue({
      dialogs: { outline: true, meetingHistory: false },
      open: mockOpenDialog,
      close: mockCloseDialog,
      toggle: mockToggleDialog,
    });
    const { result } = renderHook(() => useEditor());
    expect(result.current.isAnyModalOpen).toBe(true);
  });

  it('6. handleNodeClick — gestures.onNodeClick 호출', () => {
    const { result } = renderHook(() => useEditor());
    const mockEvent = {} as React.MouseEvent;
    const mockNode = { id: 'n1', data: { mentionCount: 0 } } as unknown as Node;
    act(() => {
      result.current.handleNodeClick(mockEvent, mockNode);
    });
    expect(mockGesturesOnNodeClick).toHaveBeenCalledWith(mockEvent, mockNode);
  });

  it('7. handleNodeClick — mentionCount > 0 && 다른 노드 → meetingFlowNode 설정', () => {
    const { result } = renderHook(() => useEditor());
    const mockNode = { id: 'n1', data: { mentionCount: 3 } } as unknown as Node;
    act(() => {
      result.current.handleNodeClick({} as React.MouseEvent, mockNode);
    });
    expect(result.current.meetingFlowNode).not.toBeNull();
    expect(result.current.meetingFlowNode?.id).toBe('n1');
  });

  it('8. 같은 노드 재클릭 → meetingFlowNode null (토글 off)', () => {
    const { result } = renderHook(() => useEditor());
    const mockNode = { id: 'n1', data: { mentionCount: 3 } } as unknown as Node;
    act(() => {
      result.current.handleNodeClick({} as React.MouseEvent, mockNode);
    });
    expect(result.current.meetingFlowNode?.id).toBe('n1');
    act(() => {
      result.current.handleNodeClick({} as React.MouseEvent, mockNode);
    });
    expect(result.current.meetingFlowNode).toBeNull();
  });

  it('9. handleNodeClick — mentionCount === 0 → meetingFlowNode 변경 없음', () => {
    const { result } = renderHook(() => useEditor());
    const mockNode = { id: 'n2', data: { mentionCount: 0 } } as unknown as Node;
    act(() => {
      result.current.handleNodeClick({} as React.MouseEvent, mockNode);
    });
    expect(result.current.meetingFlowNode).toBeNull();
  });
});
