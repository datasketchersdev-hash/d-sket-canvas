import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow, useStore } from '@xyflow/react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { nodeTypes } from '@/components/canvas/nodes';
import { edgeTypes } from '@/components/canvas/edges';
import { layoutMeetingAgenda, meetingAgendaViewportWidth, retainMeetingAgendaPositions } from '@/lib/meetingAgendaLayout';
import type { useMeetingAgendaVM } from '@/hooks/mvvm/useMeetingAgendaVM';

type AgendaViewModel = ReturnType<typeof useMeetingAgendaVM>;
const emptyTranscript: NonNullable<AgendaViewModel['source']> = [];

function AgendaViewport({ width }: { width: number }) {
  const paneWidth = useStore(state => state.width);
  const paneHeight = useStore(state => state.height);
  const { setViewport } = useReactFlow();
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !paneWidth || !paneHeight || !width) return;
    initialized.current = true;
    const zoom = Math.min(1, Math.max(0.15, (paneWidth - 40) / width), Math.max(0.5, (paneHeight - 46) / 570));
    void setViewport({ x: (paneWidth - width * zoom) / 2, y: 34, zoom });
  }, [paneWidth, paneHeight, width, setViewport]);
  return null;
}

function AgendaFlow({ diagram, transcript, compact }: {
  diagram: NonNullable<AgendaViewModel['view']>;
  transcript: NonNullable<AgendaViewModel['source']>;
  compact: boolean;
}) {
  const previous = useRef<ReturnType<typeof layoutMeetingAgenda> | undefined>(undefined);
  const graph = useMemo(() => retainMeetingAgendaPositions(
    layoutMeetingAgenda(diagram, transcript, compact), previous.current,
  ), [diagram, transcript, compact]);
  useLayoutEffect(() => { previous.current = graph; }, [graph]);
  return (
    <ReactFlowProvider>
      <ReactFlow
        nodes={graph.nodes}
        edges={graph.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        panOnScroll
        minZoom={0.12}
        maxZoom={4}
        proOptions={{ hideAttribution: true }}
      >
        <AgendaViewport width={meetingAgendaViewportWidth(compact)} />
        <Background gap={16} size={1} />
        {!compact && <Controls showInteractive={false} position="bottom-right" />}
      </ReactFlow>
    </ReactFlowProvider>
  );
}

export function MeetingAgendaPreview({ agenda, compact }: { agenda: AgendaViewModel; compact: boolean }) {
  const { t } = useTranslation('meeting');
  return (
    <section aria-label={t('agenda.title')} className="meeting-agenda-view absolute inset-0 z-20 bg-[var(--color-background)]">
      <header className="pointer-events-none absolute inset-x-0 top-16 z-10 px-4 md:top-[80px] md:px-[9%]">
        <div className="flex items-center gap-2.5">
          <h2 className="text-xl font-bold leading-tight md:text-[28px]">{t('agenda.title')}</h2>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px]">
            {agenda.live && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-green-400" />}
            {t(agenda.live ? 'agenda.live' : 'agenda.final')}
          </span>
          {!agenda.live && (
            <Button variant="ghost" size="sm" className="pointer-events-auto ml-auto"
              onClick={agenda.dismiss} aria-label={t('agenda.close')}>
              <X size={16} aria-hidden />
            </Button>
          )}
        </div>
        {agenda.view && <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{t('agenda.nodeHint')}</p>}
      </header>
      <div className="absolute inset-x-0 bottom-5 top-[112px] md:top-[135px]">
        {agenda.view?.topics.length ? (
          <AgendaFlow key={String(compact)} diagram={agenda.view} transcript={agenda.source ?? emptyTranscript} compact={compact} />
        ) : (
          <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-[var(--color-text-secondary)]">
            {t(agenda.live ? 'agenda.listening' : 'agenda.noSources')}
          </p>
        )}
        {agenda.loadError && (
          <p role="status" className="pointer-events-none absolute inset-x-0 top-0 text-center text-xs text-[var(--color-text-secondary)]">
            {t('agenda.loadError')}
          </p>
        )}
      </div>
    </section>
  );
}
