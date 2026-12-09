export {
  useCanvasStore,
  useCanvasNodes,
  useCanvasEdges,
  useCanvasViewport,
  useCanvasSettings,
  useIsDirty,
  useCanUndo,
  useCanRedo,
  // Selective selectors with shallow comparison (Sprint 10)
  useCanvasActions,
  useCanvasSelection,
  useCanvasViewportState,
  useCanvasHistory,
  useCanvasStatus,
  useCanvasMeta,
  useNode,
  useEdge,
  useNodesByIds,
  useEdgesByIds,
  useNodesCount,
  useEdgesCount,
} from './canvasStore';

// Selection store (선택 상태 단일 source of truth)
export {
  useSelectionStore,
  useSelectedNodeIds,
  useSelectedEdgeIds,
  useSelectedNodeIds as useSelectionNodeIds,
  useSelectedEdgeIds as useSelectionEdgeIds,
  useSelectionState,
} from './selectionStore';

export {
  useAuthStore,
  useUser,
  useIsAuthenticated,
  useAuthLoading,
  useAuthError,
  useAuthInitialized,
  useBackendUnavailable,
} from './authStore';

export {
  useAIStore,
  useIsGenerating,
  useGenerationProgress,
  useGenerationStep,
  useGeneratedNodes,
  useGeneratedEdges,
  useGenerationError,
  useCreditBalance,
  useCreditBalanceData,
  useCreditTier,
  useCreditSummary,
  useIsLowBalance,
  useTemplates,
  useGenerationHistory,
  useDefaultByokProvider,
  useDefaultByokModel,
} from './aiStore';

export {
  useCollaborationStore,
  useConnectionState,
  useIsCollaborationConnected,
  useIsReconnecting,
  useConnectionError,
  useParticipants,
  useCursors,
  useSelections,
  usePendingOperations,
  useVersions,
  usePendingConflict,
} from './collaborationStore';

export {
  useHistoryStore,
  useUndoStack,
  useRedoStack,
  useServerHistory,
  useIsLoadingHistory,
  useHasMoreHistory,
  useCurrentVersion,
  useIsPreviewMode,
  usePreviewVersion,
  useCombinedHistory,
} from './historyStore';

export {
  usePermissionStore,
  useCurrentWorkspace,
  useWorkspacesLoading,
  useTeams,
  useCurrentTeam,
  useTeamMembers,
  useCanvasPermissions,
  useShareLinks,
  usePendingInvitations,
} from './permissionStore';

export {
  useFolderStore,
  useFolderTree,
  useExpandedFolders,
  useSelectedFolderId,
  useSelectedCanvasId,
  useFolderSearchQuery,
  useFolderSearchResults,
  useFolderLoading,
  useFolderError,
  useFolder,
  useIsFolderExpanded,
} from './folderStore';

export {
  useExportStore,
  useIsExporting,
  useExportProgress,
  useLastExport,
  useExportError,
  useIsImporting,
  useImportProgress,
  useLastImport,
  useImportError,
  useCanvasTemplates,
  useIsLoadingTemplates,
  useTemplatesError,
  useSelectedTemplate,
  useTemplateCategories,
  useTemplateQuery,
  useTemplatePagination,
} from './exportStore';

export {
  useSettingsStore,
  useSettings,
  useTheme,
  useNotifications,
  useLanguage,
  useAIPromptStrategy,
  useSpeechLanguage,
  useIsSavingSettings,
  useSaveError,
  useSaveSuccess,
  useIsSettingsLoaded,
} from './settingsStore';
export type { Theme, Language, UserSettings, AIPromptStrategy, SpeechLanguage } from './settingsStore';

// AI-GEN-003: 대화형 AI 채팅 스토어
export { useChatStore } from './chatStore';
export type { ChatMessage } from './chatStore';

// Meeting MVP
export {
  useMeetingStore,
  useMeetingStatus,
  useMeetingTranscripts,
  useMeetingElapsedSeconds,
  useIsMeetingActive,
  useMeetingInterimText,
  useMeetingTitle,
  useMeetingCreditsUsed,
} from './meetingStore';
export type { TranscriptEntry, MeetingStatus } from './meetingStore';
