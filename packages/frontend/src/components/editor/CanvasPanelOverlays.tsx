/**
 * CanvasPanelOverlays
 *
 * Extracted from Editor.tsx (#865): all ReactFlow children that were inlined
 * inside <ReactFlow> — Background, MiniMap, Panel overlays, CursorOverlay,
 * SnapGuideOverlay, NodePalette — moved here to keep CanvasEditorInner lean.
 *
 * Behaviour is identical to the inline version; only location changed.
 */

import type * as React from 'react';
import { Panel, Background, MiniMap, BackgroundVariant, type Node } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { MessageCircle, MapPin, List } from 'lucide-react';

import { Button, ToastCard } from '@d-sket/design-system';
import { AIGenerateInline, GenerationProgressInline } from '@/components/ai';
import { CursorOverlay, ConnectionStatus } from '@/components/collaboration';
import { SnapGuideOverlay } from '@/components/canvas/SnapGuideOverlay';
import { CanvasWatermark } from '@/components/canvas/CanvasWatermark';
import { GridToggleIcon } from '@/components/canvas/GridToggleIcon';
import NodePalette from '@/components/canvas/NodePalette';
import type { CanvasSettings, CanvasNodeType, CanvasNode } from '@/types';
import type { DialogState } from '@/hooks/useCanvasDialogs';
import type { GuideLine } from '@/hooks/useSnapGuide';
import { CanvasLocalToast } from './CanvasLocalToast';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface CanvasPanelOverlaysProps {
  // Grid / Minimap
  isGridVisible: boolean;
  setIsGridVisible: (v: boolean) => void;
  isMinimapVisible: boolean;
  setIsMinimapVisible: (v: boolean) => void;
  settings: CanvasSettings;
  updateSettings: (patch: Partial<CanvasSettings>) => void;
  /** MiniMap node-color resolver (stable function ref from Editor) */
  getNodeColor: (node: Node) => string;

  // Selection
  selectedNodeIds: string[];

  // Import position mode
  importPositionMode: boolean;
  handleCancelImportPosition: () => void;

  // AI generation
  isGenerating: boolean;
  generationStep: string;
  generatedNodes: CanvasNode[];
  cancelGeneration: () => void;
  showSuccessToast: boolean;

  // Dialogs
  dialogs: DialogState;
  closeDialog: (key: keyof DialogState) => void;
  toggleDialog: (key: keyof DialogState) => void;

  // Canvas id (AI panel)
  canvasId: string;

  // Snap guides
  snapGuides: GuideLine[];

  // Node palette
  handleAddNode: (type: CanvasNodeType, position?: { x: number; y: number }) => void;

  // Presentation
  isPresentationActive?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CanvasPanelOverlays({
  isGridVisible,
  setIsGridVisible,
  isMinimapVisible,
  setIsMinimapVisible,
  settings,
  updateSettings,
  getNodeColor,
  selectedNodeIds,
  importPositionMode,
  handleCancelImportPosition,
  isGenerating,
  generationStep,
  generatedNodes,
  cancelGeneration,
  showSuccessToast,
  dialogs,
  closeDialog,
  toggleDialog,
  canvasId,
  snapGuides,
  handleAddNode,
  isPresentationActive = false,
}: CanvasPanelOverlaysProps) {
  const { t } = useTranslation('editor');

  return (
    <>
      {/* Background grid */}
      {isGridVisible && settings.gridEnabled && (
        <Background
          variant={BackgroundVariant.Dots}
          gap={settings.gridSize}
          size={1}
          color="var(--color-border)"
        />
      )}

      {/* Minimap — MINIMAP-001: 토글 가능, 모바일 좌하단 / 데스크탑 우하단
          MOBILE-UX-001-v2: 모바일에서 미니맵 버튼 바로 위에 표시
          inline style bottom/left로 버튼 상대 위치 계산 (important 클래스 제거) */}
      {isMinimapVisible && (
        <MiniMap
          className="!right-auto !rounded-lg !border !border-[var(--color-border)] !bg-[var(--color-surface)] !shadow-lg md:!bottom-20 md:!left-auto md:!right-4"
          style={{
            width: 140,
            height: 90,
            // 모바일: 미니맵 버튼(h-9=36px + p-1.5×2=12px = 48px) 위 8px 갭
            // 버튼 bottom: calc(safe-area + 96px) → 미니맵 bottom: calc(safe-area + 96+48+8=152px)
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 152px)' as React.CSSProperties['bottom'],
            left: 12,
          }}
          nodeColor={getNodeColor}
          maskColor="rgba(0, 0, 0, 0.1)"
          pannable
          zoomable
        />
      )}

      {/* Canvas view toggles — grid sits to the left of minimap. */}
      <Panel position="bottom-right" className="!bottom-20 !right-4 hidden xl:block">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              const next = !isGridVisible;
              setIsGridVisible(next);
              // GRID-004: 토글 버튼도 settings에 반영하여 자동저장에 포함
              updateSettings({ gridEnabled: next });
            }}
            title={isGridVisible ? t('grid.hide') : t('grid.show')}
            aria-label={isGridVisible ? t('grid.hide') : t('grid.show')}
            className="relative overflow-hidden !shadow-md"
          >
            <GridToggleIcon isGridVisible={isGridVisible} />
          </Button>

          <Button
            variant={isMinimapVisible ? 'primary' : 'ghost'}
            size="icon-sm"
            onClick={() => {
              const next = !isMinimapVisible;
              setIsMinimapVisible(next);
              // MINIMAP-003: 토글 버튼도 settings에 반영하여 자동저장에 포함
              updateSettings({ showMinimap: next });
            }}
            title={isMinimapVisible ? t('minimap.hide') : t('minimap.show')}
            aria-label={isMinimapVisible ? t('minimap.hide') : t('minimap.show')}
            className="!shadow-md"
          >
            <MapPin className="h-4 w-4" />
          </Button>
        </div>
      </Panel>

      {/* Selection count indicator */}
      {selectedNodeIds.length > 1 && (
        <Panel position="bottom-center" className="!bottom-4">
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 shadow-lg"
          >
            <span className="text-sm text-[var(--color-text-secondary)]">
              {t('selection.nodesSelected', { count: selectedNodeIds.length })}
            </span>
          </div>
        </Panel>
      )}

      {/* Import Position Selection Mode indicator */}
      {importPositionMode && (
        <Panel position="top-center" className="!top-20">
          <div className="flex items-center gap-3 rounded-lg border border-primary-200 bg-primary-50 px-4 py-3 shadow-lg dark:border-primary-800 dark:bg-primary-950">
            <MapPin className="h-5 w-5 text-primary-500 animate-pulse" />
            <div>
              <p className="text-sm font-medium text-primary-700 dark:text-primary-300">
                {t('importPosition.title')}
              </p>
              <p className="text-xs text-primary-600 dark:text-primary-400">
                {t('importPosition.hint')}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCancelImportPosition}
            >
              {t('importPosition.cancel')}
            </Button>
          </div>
        </Panel>
      )}

      {/* AI Generation progress indicator (inline) */}
      {isGenerating && (
        <Panel position="top-center" className="!top-20">
          <GenerationProgressInline
            step={generationStep}
            nodeCount={generatedNodes.length}
            onCancel={cancelGeneration}
          />
        </Panel>
      )}

      {/* Success toast */}
      {showSuccessToast && (
        <CanvasLocalToast>
          <ToastCard title={t('canvasGeneratedSuccess')} variant="success" role="status" />
        </CanvasLocalToast>
      )}

      {/* Connection status indicator */}
      {!isPresentationActive && (
        <Panel position="bottom-left" className="!bottom-4 !left-16">
          <ConnectionStatus showLabel={false} />
        </Panel>
      )}

      {/* #923: Free 플랜 워터마크 + Pro CTA — Pro/Enterprise 사용자에겐 자동 숨김 */}
      {!isPresentationActive && (
        <Panel position="bottom-right" className="!bottom-4 !right-4">
          <CanvasWatermark />
        </Panel>
      )}

      {/* Desktop utility toggles — outline sits to the left of comments. */}
      {!isPresentationActive && (
      <Panel position="top-right" className="!top-16 !right-4 hidden xl:block">
        <div className="flex items-center gap-2">
          <Button
            variant={dialogs.outline ? 'primary' : 'ghost'}
            size="icon"
            onClick={() => toggleDialog('outline')}
            title={dialogs.outline ? t('outline.hide', 'Hide outline') : t('outline.show', 'Show outline')}
            aria-label={dialogs.outline ? t('outline.hide', 'Hide outline') : t('outline.show', 'Show outline')}
            data-testid="toolbar-outline-btn"
          >
            <List className="h-5 w-5" />
          </Button>

          <Button
            variant={dialogs.comment ? 'primary' : 'ghost'}
            size="icon"
            onClick={() => toggleDialog('comment')}
            title={dialogs.comment ? t('comment.hide') : t('comment.show')}
            aria-label={dialogs.comment ? t('comment.hide') : t('comment.show')}
          >
            <MessageCircle className="h-5 w-5" />
          </Button>
        </div>
      </Panel>
      )}

      {/* AI Generate Dialog (#1288: Panel → Dialog variant=ai)
          FE-AI-403-UX-001: 생성 중 Dialog를 닫지 않음 — closeOnOutsideClick=false by component
          Dialog는 ESC, 외부 클릭, focus trap을 자체 처리 */}
      {canvasId && (
        <AIGenerateInline
          canvasId={canvasId}
          open={dialogs.ai}
          onClose={() => closeDialog('ai')}
        />
      )}

      {/* Remote cursors overlay */}
      <CursorOverlay />

      {/* Smart Guide overlay */}
      <SnapGuideOverlay guides={snapGuides} />

      {/* Desktop node palette — 데스크탑 하단 노드 추가 바 (md:block, 모바일은 MobileNodeBar) */}
      {!isPresentationActive && <NodePalette onAddNode={handleAddNode} />}
    </>
  );
}
