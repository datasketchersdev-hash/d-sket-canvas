/**
 * History Preview Modal Component
 * Preview canvas at a specific version
 */

import { useCallback, useEffect, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  BackgroundVariant,
  type Node,
  type Edge,
} from '@xyflow/react';
import { X, RotateCcw, ArrowLeftRight, AlertCircle } from 'lucide-react';
import '@xyflow/react/dist/style.css';

import { Button } from '@d-sket/design-system';
import { useNodeTypes } from '@/contexts/NodeTypesContext';
import { edgeTypes } from '@/components/canvas/edges';
import { historyApi } from '@/lib/api/history';
import type { CanvasSnapshot } from '@/types/history';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logger';

interface HistoryPreviewProps {
  canvasId: string;
  version: number;
  isOpen: boolean;
  onClose: () => void;
  onRestore: () => void;
}

/**
 * History Preview Modal
 * Shows a read-only preview of the canvas at a specific version
 */
export function HistoryPreview({
  canvasId,
  version,
  isOpen,
  onClose,
  onRestore,
}: HistoryPreviewProps) {
  const { nodeTypes } = useNodeTypes(); // #917: Context로 nodeTypes 수신
  const [snapshot, setSnapshot] = useState<CanvasSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showComparison, setShowComparison] = useState(false);
  const [currentSnapshot, setCurrentSnapshot] = useState<CanvasSnapshot | null>(null);

  // Fetch snapshot when version changes
  useEffect(() => {
    if (!isOpen || !canvasId || version === null) return;

    const fetchSnapshot = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const data = await historyApi.getSnapshot(canvasId, version);
        setSnapshot(data);
      } catch (err) {
        logger.error('Failed to fetch snapshot:', err);
        setError('Failed to load snapshot');
      } finally {
        setIsLoading(false);
      }
    };

    fetchSnapshot();
  }, [canvasId, version, isOpen]);

  // Fetch current snapshot for comparison
  useEffect(() => {
    if (!isOpen || !canvasId || !showComparison) return;

    const fetchCurrentSnapshot = async () => {
      try {
        // Fetch latest version (version -1 or special endpoint)
        const response = await historyApi.getHistory(canvasId, { limit: 1 });
        const latestEntry = response.entries[0];
        if (latestEntry) {
          const latestVersion = latestEntry.canvasVersion;
          const data = await historyApi.getSnapshot(canvasId, latestVersion);
          setCurrentSnapshot(data);
        }
      } catch (err) {
        logger.error('Failed to fetch current snapshot:', err);
      }
    };

    fetchCurrentSnapshot();
  }, [canvasId, showComparison, isOpen]);

  const handleRestore = useCallback(() => {
    onRestore();
    onClose();
  }, [onRestore, onClose]);

  const toggleComparison = useCallback(() => {
    setShowComparison(!showComparison);
  }, [showComparison]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className={cn(
          'relative z-10 w-[90vw] h-[85vh] max-w-7xl',
          'bg-[var(--color-surface)] rounded-xl shadow-2xl',
          'flex flex-col overflow-hidden'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
              Preview Version {version}
            </h2>
            {snapshot && (
              <span className="text-sm text-[var(--color-text-secondary)]">
                {new Date(snapshot.createdAt).toLocaleString()}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={toggleComparison}
              className="gap-2"
            >
              <ArrowLeftRight className="w-4 h-4" />
              {showComparison ? 'Hide Comparison' : 'Compare with Current'}
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={handleRestore}
              className="gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Restore This Version
            </Button>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              title="Close preview"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 flex min-h-0">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-[var(--color-text-secondary)]">
                  Loading snapshot...
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-center">
                <AlertCircle className="w-12 h-12 text-error-500" />
                <div>
                  <p className="text-[var(--color-text-primary)] font-medium">
                    Failed to load preview
                  </p>
                  <p className="text-sm text-[var(--color-text-secondary)]">
                    {error}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          ) : snapshot ? (
            <>
              {/* Preview Canvas */}
              <div
                className={cn(
                  'flex-1 border-r border-[var(--color-border)]',
                  showComparison && 'w-1/2'
                )}
              >
                <div className="h-full relative">
                  <div className="absolute top-2 left-2 z-10 px-2 py-1 text-xs font-medium bg-[var(--color-surface)] rounded border border-[var(--color-border)] shadow-sm">
                    Version {version} (Preview)
                  </div>
                  <ReactFlow
                    nodes={snapshot.nodes as Node[]}
                    edges={snapshot.edges as Edge[]}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    defaultViewport={snapshot.viewport}
                    fitView
                    fitViewOptions={{ padding: 0.2 }}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable={false}
                    panOnDrag
                    zoomOnScroll
                    zoomOnPinch
                    minZoom={0.1}
                    maxZoom={4}
                    className="bg-[var(--color-background)]"
                    proOptions={{ hideAttribution: true }}
                  >
                    <Background
                      variant={BackgroundVariant.Dots}
                      gap={20}
                      size={1}
                      color="var(--color-border)"
                    />
                    <Controls
                      showInteractive={false}
                      className="!bg-[var(--color-surface)] !border-[var(--color-border)] !shadow-md"
                    />
                  </ReactFlow>
                </div>
              </div>

              {/* Current Canvas (Comparison) */}
              {showComparison && currentSnapshot && (
                <div className="w-1/2">
                  <div className="h-full relative">
                    <div className="absolute top-2 left-2 z-10 px-2 py-1 text-xs font-medium bg-[var(--color-surface)] rounded border border-[var(--color-border)] shadow-sm">
                      Current Version
                    </div>
                    <ReactFlow
                      nodes={currentSnapshot.nodes as Node[]}
                      edges={currentSnapshot.edges as Edge[]}
                      nodeTypes={nodeTypes}
                      edgeTypes={edgeTypes}
                      defaultViewport={currentSnapshot.viewport}
                      fitView
                      fitViewOptions={{ padding: 0.2 }}
                      nodesDraggable={false}
                      nodesConnectable={false}
                      elementsSelectable={false}
                      panOnDrag
                      zoomOnScroll
                      zoomOnPinch
                      minZoom={0.1}
                      maxZoom={4}
                      className="bg-[var(--color-background)]"
                      proOptions={{ hideAttribution: true }}
                    >
                      <Background
                        variant={BackgroundVariant.Dots}
                        gap={20}
                        size={1}
                        color="var(--color-border)"
                      />
                      <Controls
                        showInteractive={false}
                        className="!bg-[var(--color-surface)] !border-[var(--color-border)] !shadow-md"
                      />
                    </ReactFlow>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
          <div className="flex items-center justify-between text-sm text-[var(--color-text-secondary)]">
            <div className="flex items-center gap-4">
              {snapshot && (
                <>
                  <span>{snapshot.nodes.length} nodes</span>
                  <span>{snapshot.edges.length} connections</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs">
                Press <kbd className="px-1.5 py-0.5 bg-[var(--color-background)] rounded font-mono">Esc</kbd> to close
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HistoryPreview;
