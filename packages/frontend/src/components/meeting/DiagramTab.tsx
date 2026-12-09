/**
 * DiagramTab (#828)
 *
 * Extracted from MeetingEndDialog.tsx.
 * Shows diagram stats, fitView button, and relation extraction.
 */

import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, HelpCircle, ZoomIn, Network, Loader2 } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { RelationSuggestionPanel } from './RelationSuggestionPanel';
import type { RelationExtractionResult } from '@/lib/api/meeting';

interface DiagramTabProps {
  nodesCreatedCount: number;
  transcriptsCount: number;
  structuringCount: number;
  creditsUsed: number;
  elapsedSeconds: number;
  canvasNodesCount: number;
  onFitView?: () => void;
  onFitViewClick: () => void;
  isExtracting: boolean;
  relationResult: RelationExtractionResult | null;
  extractionError: string | null;
  onExtractRelations: () => void;
  onAcceptRelations: (
    suggestedNodes: RelationExtractionResult['suggestedNodes'],
    suggestedEdges: RelationExtractionResult['suggestedEdges'],
  ) => void;
  onRejectRelations: () => void;
  onCloseRelations: () => void;
}

export function DiagramTab({
  nodesCreatedCount,
  transcriptsCount,
  structuringCount,
  creditsUsed,
  elapsedSeconds,
  canvasNodesCount,
  onFitView,
  onFitViewClick,
  isExtracting,
  relationResult,
  extractionError,
  onExtractRelations,
  onAcceptRelations,
  onRejectRelations,
  onCloseRelations,
}: DiagramTabProps) {
  const { t } = useTranslation('meeting');

  return (
    <Tabs.Content value="diagram" className="p-6">
      <div className="space-y-4">
        {/* Node creation result */}
        {nodesCreatedCount > 0 ? (
          <div className="flex items-start gap-3 rounded-lg bg-[var(--color-surface-raised)] p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-500" />
            <div>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                {t('endDialog.nodesCreated', { count: nodesCreatedCount })}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">
                {t('endDialog.nodesCreatedDesc')}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-lg bg-[var(--color-surface-raised)] p-4">
            <HelpCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-text-tertiary)]" />
            <div>
              <p className="text-sm font-medium text-[var(--color-text-primary)]">
                {t('endDialog.noNodesCreated')}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">
                {t('endDialog.noNodesDesc')}
              </p>
            </div>
          </div>
        )}

        {/* #23: Meeting statistics grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg bg-[var(--color-surface-raised)] p-3 text-center">
            <p className="text-lg font-bold text-[var(--color-text-primary)]">{transcriptsCount}</p>
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('endDialog.stats.transcripts')}</p>
          </div>
          <div className="rounded-lg bg-[var(--color-surface-raised)] p-3 text-center">
            <p className="text-lg font-bold text-[var(--color-text-primary)]">{structuringCount}</p>
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('endDialog.stats.structuring')}</p>
          </div>
          <div className="rounded-lg bg-[var(--color-surface-raised)] p-3 text-center">
            <p className="text-lg font-bold text-[var(--color-text-primary)]">{creditsUsed}</p>
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('endDialog.stats.credits')}</p>
          </div>
          <div className="rounded-lg bg-[var(--color-surface-raised)] p-3 text-center">
            <p className="text-lg font-bold text-[var(--color-text-primary)]">
              {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
            </p>
            <p className="text-xs text-[var(--color-text-tertiary)]">{t('endDialog.stats.duration')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <p className="text-xs text-[var(--color-text-tertiary)]">
            {t('endDialog.canvasNodes', { count: canvasNodesCount })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onFitViewClick}
            className="gap-2"
            disabled={!onFitView}
          >
            <ZoomIn className="h-4 w-4" />
            {t('endDialog.fitView')}
          </Button>

          {/* #952: Extract Relations button */}
          {transcriptsCount > 0 && !relationResult && (
            <Button
              variant="outline"
              size="sm"
              onClick={onExtractRelations}
              className="gap-2"
              disabled={isExtracting}
            >
              {isExtracting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Network className="h-4 w-4" />
              )}
              {isExtracting
                ? t('relations.extracting', 'Extracting...')
                : t('relations.extract', 'Extract Relations')
              }
            </Button>
          )}
        </div>

        {/* #952: Extraction error */}
        {extractionError && (
          <p className="text-xs text-error-500">{extractionError}</p>
        )}

        {/* #952: Relation Suggestion Panel */}
        {relationResult && (
          <RelationSuggestionPanel
            result={relationResult}
            isLoading={isExtracting}
            onAccept={onAcceptRelations}
            onReject={onRejectRelations}
            onClose={onCloseRelations}
          />
        )}
      </div>
    </Tabs.Content>
  );
}
