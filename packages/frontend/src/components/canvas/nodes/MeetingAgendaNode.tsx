import { useId, useState, type ReactElement } from 'react';
import { useReactFlow, type NodeProps } from '@xyflow/react';
import { ChevronDown, ChevronRight, CircleAlert, MessageSquareQuote, Pencil, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@d-sket/design-system';
import type { CanvasNode, CanvasNodeData } from '@/types';
import { useTextNode } from '@/hooks/mvvm/useTextNode';
import { useTouchDoubleTap } from '@/hooks/useTouchDoubleTap';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';
import { SnapNodeResizer } from '../SnapNodeResizer';

function formatTime(ms: number) {
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function Conversation({ data, children }: { data: CanvasNodeData; children: ReactElement }) {
  const { t } = useTranslation('meeting');
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent size="sm" className="sm:!left-auto sm:!right-4 sm:!top-20 sm:!w-[408px] sm:!max-w-[calc(100vw-2rem)] sm:!translate-x-0 sm:!translate-y-0">
        <DialogHeader>
          <DialogTitle>{t('agenda.conversation')}</DialogTitle>
          <DialogDescription>{data.label}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65dvh] space-y-5 overflow-y-auto">
          {data.speakerTurns?.length ? data.speakerTurns.map(turn => (
            <blockquote key={turn.id} className="border-l border-[var(--color-border)] pl-3">
              <div className="mb-1 flex flex-wrap gap-x-3 text-xs text-[var(--color-text-secondary)]">
                <time className="font-medium text-primary-500">{formatTime(turn.startMs)}</time>
                <span>{turn.speakerName || t('unidentifiedSpeaker')}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{turn.text}</p>
            </blockquote>
          )) : <p className="text-sm text-[var(--color-text-secondary)]">{t('agenda.noSources')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Agenda display and source links on the same editable text node. */
export function MeetingAgendaNode({ id, data, selected, draggable, isConnectable }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('meeting');
  const vm = useTextNode(id, data);
  const { getNodesBounds, getZoom, setCenter } = useReactFlow<CanvasNode>();
  const editOnTouch = useTouchDoubleTap(() => {
    vm.handleDoubleClick();
    if (!window.matchMedia('(max-width: 767px)').matches || getZoom() >= 0.85) return;
    const { x, y, width, height } = getNodesBounds([id]);
    if (width <= 0 || height <= 0) return;
    const readableZoom = Math.min(1, (window.innerWidth - 32) / width);
    if (readableZoom > getZoom()) {
      void setCenter(x + width / 2, y + height / 2, { zoom: readableZoom, duration: 160 });
    }
  });
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const card = data.meetingAgenda;
  if (!card) return null;

  const editable = draggable !== false && !data.locked;
  const related = (label: string) => (
    <Conversation data={data}>
      <button type="button" aria-label={label} title={label} data-testid={`agenda-source-${id}`}
        className="meeting-agenda-accent nodrag nopan shrink-0 rounded p-1 hover:bg-[var(--color-hover)]"
        onDoubleClick={event => event.stopPropagation()} onTouchEnd={event => event.stopPropagation()}>
        <MessageSquareQuote size={14} aria-hidden />
      </button>
    </Conversation>
  );
  const editor = (
    <textarea ref={vm.textareaRef} value={vm.text} onChange={event => vm.setText(event.target.value)}
      onBlur={vm.handleBlur} onKeyDown={vm.handleKeyDown} aria-label={t('agenda.editCard')}
      className="nodrag nopan nowheel min-h-8 w-full resize-none bg-transparent text-inherit outline-none" />
  );
  const affordances = editable && (
    <>
      <SnapNodeResizer minWidth={100} minHeight={36} isVisible={selected} />
      <NodeEditingBadge nodeId={id} />
    </>
  );

  if (card.kind === 'insight' && card.note) {
    const open = expanded || vm.isEditing;
    return (
      <article className="meeting-agenda-insight group" data-testid={`node-${id}`}>
        {affordances}
        {editable && isConnectable && <BaseNodeHandles />}
        <div className="flex items-center px-3">
          <button type="button" className="nodrag nopan flex min-w-0 flex-1 items-center gap-2.5 py-2 text-sm font-bold"
            aria-label={`${t('agenda.insight')} ${data.label ?? ''}`} aria-expanded={open} aria-controls={contentId}
            onClick={() => setExpanded(value => !value)}>
            <Sparkles size={16} className="meeting-agenda-accent shrink-0" aria-hidden />
            <span>{t('agenda.insight')}</span>
            <span className="ml-auto text-xs font-medium text-[var(--color-text-secondary)]">{t(open ? 'agenda.collapse' : 'agenda.expand')}</span>
            <ChevronDown size={16} className={open ? 'rotate-180' : undefined} aria-hidden />
          </button>
          {editable && (
            <button type="button" className="nodrag nopan ml-2 rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)]"
              title={t('agenda.editCard')} aria-label={t('agenda.editCard')}
              onClick={() => { setExpanded(true); vm.handleDoubleClick(); }}>
              <Pencil size={14} aria-hidden />
            </button>
          )}
        </div>
        <div id={contentId} hidden={!open} className="nodrag nopan nowheel mx-3.5 max-h-56 overflow-y-auto border-t border-[var(--meeting-insight-divider)] py-2.5">
          {vm.isEditing ? editor : <p className="mb-2 break-words text-sm font-medium leading-5">{card.note.implication}</p>}
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs leading-[18px]">
            <dt className="text-[var(--color-text-secondary)]">{t('agenda.rationale')}</dt>
            <dd className="break-words text-[var(--color-text-secondary)]">{card.note.rationale}</dd>
            <dt className="text-[var(--color-text-secondary)]">{t('agenda.question')}</dt>
            <dd className="break-words">{card.note.question}</dd>
          </dl>
          <Conversation data={data}>
            <button type="button" className="meeting-agenda-accent mt-2 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline">
              <MessageSquareQuote size={14} aria-hidden />{t('agenda.relatedConversation')}<ChevronRight size={13} aria-hidden />
            </button>
          </Conversation>
        </div>
      </article>
    );
  }

  const speakers = card.kind === 'detail'
    ? [...new Set(data.speakerTurns?.flatMap(turn => turn.speakerName ? [turn.speakerName] : []))]
    : [];

  const content = (
    <>
      {card.kind === 'check' && <CircleAlert size={15} className="shrink-0" aria-hidden />}
      <span className="min-w-0">
        <span className="meeting-agenda-label line-clamp-2 break-keep [overflow-wrap:anywhere]">{data.label ?? data.text}</span>
        {speakers.length > 0 && (
          <span id={contentId} className="mt-0.5 block truncate text-[10px] text-[var(--color-text-secondary)]">
            {speakers.join(', ')}
          </span>
        )}
      </span>
    </>
  );
  return (
    <article className="meeting-agenda-node group relative flex h-full w-full" data-kind={card.kind} data-tone={card.tone}
      data-testid={`node-${id}`} aria-label={data.label}
      tabIndex={editable ? 0 : undefined}
      onDoubleClick={editable ? vm.handleDoubleClick : undefined}
      onTouchEnd={editable ? editOnTouch : undefined}
      onKeyDown={editable ? vm.handleWrapperKeyDown : undefined}>
      {affordances}
      {(editable ? isConnectable : card.kind !== 'check') && <BaseNodeHandles />}
      {editable ? (
        <div className="flex min-h-[inherit] w-full items-center justify-center gap-2 rounded-[inherit] px-3 py-1 text-center">
          {vm.isEditing ? editor : <>{content}{related(t('agenda.conversation'))}</>}
        </div>
      ) : (
        <Conversation data={data}>
          <button type="button" title={data.label} aria-label={data.label}
            aria-describedby={speakers.length ? contentId : undefined}
            className="nodrag nopan flex min-h-[inherit] w-full items-center justify-center gap-2 rounded-[inherit] px-3 py-2 text-center">
            {content}
          </button>
        </Conversation>
      )}
    </article>
  );
}
