import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, TextQuote } from 'lucide-react';
import { useStore } from '@xyflow/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@d-sket/design-system';
import { useMeetingSpeaker } from '@/contexts/MeetingSpeakerContext';
import { discussionSteps } from '@/lib/meetingDiscussionSteps';
import { meetingTopicReturns } from '@/lib/meetingTopicReturns';
import type { CanvasNodeData } from '@/types';

function timestamp(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function MeetingOpinionList({ turns, title }: { turns: NonNullable<CanvasNodeData['speakerTurns']>; title: string }) {
  const { t } = useTranslation('meeting');
  const focus = useMeetingSpeaker();
  const returns = useStore(state => meetingTopicReturns(state.nodes));
  const steps = useMemo(() => discussionSteps(turns), [turns]);
  const branching = steps.length > 1 && steps.every(step => step.condition);
  return (
    <ol aria-label={t('speakerOpinions')} data-flow-layout={branching ? 'branches' : 'timeline'}
      className="nodrag nowheel min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {steps.map(({ kind, headline, condition, outcome, sources, first }) => {
        const speaker = first.speakerName || first.speakerId || t('unidentifiedSpeaker');
        const key = first.speakerId || first.speakerName;
        const selected = !!key && focus?.selected === key;
        return (
          <li key={first.id} data-step-kind={kind}
            className={`relative ml-1 border-l border-[var(--color-border)] py-1 pl-3 last:border-transparent ${selected ? 'bg-primary-100 dark:bg-primary-950' : ''}`}>
            <span aria-hidden="true" className={branching
              ? 'absolute left-0 top-4 w-2 border-t-2 border-primary-500'
              : 'absolute -left-[3.5px] top-[13px] h-1.5 w-1.5 rounded-full bg-primary-500'} />
            <div className="flex items-center gap-2 text-xs leading-5">
              <span className="font-semibold text-[var(--color-text-secondary)]">{t(`stepKind.${kind}`)}</span>
              {key && focus ? <button type="button" aria-pressed={selected}
                className="min-h-6 break-all text-left font-semibold text-primary-700 hover:underline dark:text-primary-300"
                onClick={() => focus.toggle(key)}>{speaker}</button> : <span>{speaker}</span>}
              {returns.has(first.id) && <span className="truncate text-[var(--color-text-secondary)]" data-topic-return>
                {t('topicReturn', { topic: returns.get(first.id) })}
              </span>}
            </div>
            <Dialog>
              <DialogTrigger asChild>
                <button type="button" aria-label={t('openSource', { text: headline })}
                  className="flex w-full items-start gap-1.5 rounded text-left text-base font-semibold leading-snug focus-visible:outline-2">
                  <span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
                    {condition ? <><span className="text-primary-700 dark:text-primary-300">{condition}</span> <ArrowRight aria-hidden="true" className="inline h-3.5 w-3.5" /> {outcome}</> : headline}
                  </span>
                  <TextQuote aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--color-text-secondary)]" />
                </button>
              </DialogTrigger>
              <DialogContent size="sm">
                <DialogHeader>
                  <DialogTitle>{title || t('originalSpeech')}</DialogTitle>
                  <DialogDescription>{t('originalSpeech')}</DialogDescription>
                </DialogHeader>
                <div className="max-h-[60dvh] space-y-3 overflow-y-auto">
                  {sources.map(turn => <blockquote key={turn.id} className="border-l-2 border-primary-500 pl-3">
                    <div className="mb-1 text-sm text-[var(--color-text-secondary)]">{speaker} <time>{timestamp(turn.startMs)}</time></div>
                    <p className="whitespace-pre-wrap break-words text-base">{turn.text}</p>
                  </blockquote>)}
                </div>
              </DialogContent>
            </Dialog>
          </li>
        );
      })}
    </ol>
  );
}
