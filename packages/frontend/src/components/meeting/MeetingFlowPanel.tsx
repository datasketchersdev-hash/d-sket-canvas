/**
 * MeetingFlowPanel — #1147
 *
 * 노드 클릭 시 우측에 슬라이드 인하는 사이드 패널.
 * 해당 노드의 mentionSummary + 라운드별 mentions 스니펫을 표시.
 *
 * Desktop: right sidebar (w-72, h-full, slide-in)
 * Mobile: bottom sheet
 */

import { X, MessageSquare, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import type { CanvasNode, MentionEntry } from '@/types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatTimestamp(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function MentionEntryRow({ entry }: { entry: MentionEntry }) {
  return (
    <div className="flex gap-2 py-2 border-b border-[var(--color-border)] last:border-0">
      {/* Round badge */}
      <div className="flex-shrink-0 mt-0.5">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-100 text-[10px] font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-300">
          {entry.round}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        {/* Speaker + timestamp */}
        {(entry.speakerName || entry.timestamp !== undefined) && (
          <div className="flex items-center gap-1.5 mb-0.5">
            {entry.speakerName && (
              <span className="text-[11px] font-medium text-[var(--color-text-secondary)] truncate">
                {entry.speakerName}
              </span>
            )}
            {entry.timestamp !== undefined && (
              <span className="flex items-center gap-0.5 text-[10px] text-[var(--color-text-tertiary)] flex-shrink-0">
                <Clock className="h-2.5 w-2.5" />
                {formatTimestamp(entry.timestamp)}
              </span>
            )}
          </div>
        )}
        {/* Snippet */}
        <p className="text-xs text-[var(--color-text-primary)] leading-relaxed break-words">
          &ldquo;{entry.snippet}&rdquo;
        </p>
      </div>
    </div>
  );
}

// ── Panel content (shared between desktop/mobile) ─────────────────────────────

interface PanelContentProps {
  nodeLabel: string;
  mentionCount: number;
  mentionSummary?: string;
  mentions: MentionEntry[];
  onClose: () => void;
}

function PanelContent({ nodeLabel, mentionCount, mentionSummary, mentions, onClose }: PanelContentProps) {
  const { t } = useTranslation('meeting');

  return (
    <>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-[var(--color-border)] flex-shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <MessageSquare className="h-4 w-4 text-primary-500 flex-shrink-0" />
            <span className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wide">
              {t('flow.title', { defaultValue: 'Meeting Flow' })}
            </span>
          </div>
          <p className="text-sm font-medium text-[var(--color-text-primary)] truncate" title={nodeLabel}>
            {nodeLabel}
          </p>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            {t('flow.mentionCount', { count: mentionCount, defaultValue: '{{count}} mention(s)' })}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('flow.close', { defaultValue: 'Close' })}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Summary */}
      {mentionSummary && (
        <div className="px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-surface-raised)]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-tertiary)] mb-1">
            {t('flow.summary', { defaultValue: 'Summary' })}
          </p>
          <p className="text-xs text-[var(--color-text-primary)] leading-relaxed">
            {mentionSummary}
          </p>
        </div>
      )}

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto px-4 py-2">
        {mentions.length === 0 ? (
          <p className="text-xs text-[var(--color-text-tertiary)] py-4 text-center">
            {t('flow.noMentions', { defaultValue: 'No mention details available' })}
          </p>
        ) : (
          mentions.map((entry) => (
            <MentionEntryRow key={`${entry.round}-${entry.timestamp ?? entry.snippet.slice(0, 8)}`} entry={entry} />
          ))
        )}
      </div>
    </>
  );
}

// ── Main Panel ─────────────────────────────────────────────────────────────────

export interface MeetingFlowPanelProps {
  /** The focused node (null = panel is closed) */
  node: CanvasNode | null;
  onClose: () => void;
}

export function MeetingFlowPanel({ node, onClose }: MeetingFlowPanelProps) {
  const { t } = useTranslation('meeting');
  const isOpen = node !== null;

  const mentionCount = node?.data.mentionCount ?? 0;
  const mentionSummary = node?.data.mentionSummary as string | undefined;
  const mentions: MentionEntry[] = (node?.data.mentions as MentionEntry[] | undefined) ?? [];
  const nodeLabel = (node?.data.text as string | undefined) ?? t('flow.unknownNode', { defaultValue: 'Node' });

  return (
    <>
      {/* Desktop sidebar — right edge */}
      <div
        className={cn(
          'hidden md:flex flex-col h-full bg-[var(--color-surface)] border-l border-[var(--color-border)]',
          'transition-all duration-200 ease-in-out overflow-hidden',
          isOpen ? 'w-72' : 'w-0 border-l-0',
        )}
        aria-hidden={!isOpen}
      >
        {isOpen && (
          <PanelContent
            nodeLabel={nodeLabel}
            mentionCount={mentionCount}
            mentionSummary={mentionSummary}
            mentions={mentions}
            onClose={onClose}
          />
        )}
      </div>

      {/* Mobile bottom sheet */}
      {isOpen && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-[var(--color-surface)] border-t border-[var(--color-border)] rounded-t-2xl shadow-xl max-h-[50vh] overflow-y-auto">
          <PanelContent
            nodeLabel={nodeLabel}
            mentionCount={mentionCount}
            mentionSummary={mentionSummary}
            mentions={mentions}
            onClose={onClose}
          />
        </div>
      )}
    </>
  );
}
