/**
 * MeetingEndDialog
 * Shows meeting results after session ends: diagram summary, full transcript, and AI summary.
 *
 * MVVM: 모든 store 읽기/액션은 useMeetingEndDialogVM이 흡수.
 */

import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { X, GitBranch, FileText, Sparkles, Share2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { MeetingCreditIndicator } from './MeetingCreditIndicator';
import { DiagramTab } from './DiagramTab';
import { TranscriptTab } from './TranscriptTab';
import { SummaryTab } from './SummaryTab';
import {
  getMeetingEndDefaultTab,
  useMeetingEndDialogVM,
} from '@/hooks/mvvm/useMeetingEndDialogVM';

interface MeetingEndDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Number of nodes created in this session */
  nodesCreatedCount?: number;
  agendaRevision?: number;
  /** Called when user clicks fitView */
  onFitView?: () => void;
  /** Called when user clicks share */
  onShare?: () => void;
}

type TabValue = 'diagram' | 'transcript' | 'summary';

export const MeetingEndDialog = React.memo(function MeetingEndDialog({
  isOpen,
  onClose,
  nodesCreatedCount = 0,
  agendaRevision,
  onFitView,
  onShare,
}: MeetingEndDialogProps) {
  const { t } = useTranslation('meeting');
  const [activeTab, setActiveTab] = React.useState<TabValue>('diagram');
  const vm = useMeetingEndDialogVM({ onClose, onFitView });

  React.useEffect(() => {
    if (!isOpen) return;
    setActiveTab(getMeetingEndDefaultTab(vm.summary));
  }, [isOpen, vm.summary]);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && vm.handleClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2',
            'flex max-h-[90dvh] flex-col rounded-2xl border border-[var(--glass-border)]',
            'bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl',
            'data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%]',
            'data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]'
          )}
        >
          {/* Header */}
          <div className="flex flex-shrink-0 items-center justify-between border-b border-[var(--color-border)] px-6 py-4">
            <div>
              <Dialog.Title className="text-base font-semibold text-[var(--color-text-primary)]">
                {t('endDialog.title')}
              </Dialog.Title>
              {vm.title && (
                <p className="mt-0.5 text-sm text-[var(--color-text-secondary)]">{vm.title}</p>
              )}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('endDialog.closeAriaLabel')} onClick={vm.handleClose}>
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>

          {/* Tabs */}
          <Tabs.Root
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as TabValue)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <Tabs.List className="flex flex-shrink-0 border-b border-[var(--color-border)] px-6">
              <TabTrigger value="diagram" icon={<GitBranch className="h-3.5 w-3.5" />}>
                {t('endDialog.tabs.diagram')}
              </TabTrigger>
              <TabTrigger value="transcript" icon={<FileText className="h-3.5 w-3.5" />}>
                {t('endDialog.tabs.transcript')}
                {vm.transcripts.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-[var(--color-surface-raised)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--color-text-secondary)]">
                    {vm.transcripts.length}
                  </span>
                )}
              </TabTrigger>
              <TabTrigger value="summary" icon={<Sparkles className="h-3.5 w-3.5" />}>
                {t('endDialog.tabs.summary')}
              </TabTrigger>
            </Tabs.List>

            {/* Tab contents */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              <DiagramTab
                nodesCreatedCount={nodesCreatedCount}
                transcriptsCount={vm.transcripts.length}
                structuringCount={agendaRevision ?? vm.structuringCount}
                creditsUsed={vm.creditsUsed}
                elapsedSeconds={vm.elapsedSeconds}
                canvasNodesCount={vm.canvasNodesCount}
                onFitView={onFitView}
                onFitViewClick={vm.handleFitView}
                isExtracting={vm.isExtracting}
                relationResult={vm.relationResult}
                extractionError={vm.extractionError}
                onExtractRelations={vm.handleExtractRelations}
                onAcceptRelations={vm.handleAcceptRelations}
                onRejectRelations={vm.handleRejectRelations}
                onCloseRelations={vm.closeRelationsPanel}
              />
              <TranscriptTab transcripts={vm.transcripts} />
              <SummaryTab
                summary={vm.summary}
                canCreateSummaryNodes={vm.canCreateSummaryNodes}
                summaryNodesCreated={vm.summaryNodesCreated}
                onCreateSummaryNodes={vm.handleCreateSummaryNodes}
              />
            </div>
          </Tabs.Root>

          {/* Footer */}
          <div className="flex flex-shrink-0 items-center justify-between border-t border-[var(--color-border)] px-6 py-4">
            <MeetingCreditIndicator />
            <div className="flex items-center gap-2">
              {onShare && (
                <Button variant="outline" size="sm" onClick={onShare} className="gap-2">
                  <Share2 className="h-4 w-4" />
                  {t('endDialog.shareLink')}
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={vm.handleClose}>
                {t('endDialog.close')}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
});

// ─── Internal helper ─────────────────────────────────────────────────────────

interface TabTriggerProps {
  value: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}

function TabTrigger({ value, icon, children }: TabTriggerProps) {
  return (
    <Tabs.Trigger
      value={value}
      className={cn(
        'flex items-center gap-1.5 border-b-2 border-transparent px-1 py-3 text-sm font-medium',
        'mr-6 text-[var(--color-text-secondary)] transition-colors',
        'hover:text-[var(--color-text-primary)]',
        'data-[state=active]:border-[var(--color-button-selected-foreground)] data-[state=active]:text-[var(--color-text-primary)]',
        'focus-visible:outline-none'
      )}
    >
      {icon}
      {children}
    </Tabs.Trigger>
  );
}
