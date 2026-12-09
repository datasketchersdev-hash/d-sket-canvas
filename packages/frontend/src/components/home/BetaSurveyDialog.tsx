import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@d-sket/design-system';
import { hasGuestCanvas } from '@/lib/guestCanvasStore';
import { cn } from '@/lib/utils';
import { betaSurveyOptions, type BetaSurveyAnswers, type BetaSurveySubmission } from '@/types/beta';
import './BetaSurveyDialog.css';

const questions = Object.keys(betaSurveyOptions) as Array<keyof BetaSurveyAnswers>;

interface BetaSurveyDialogProps {
  accountId: string;
  allowAutoOpen: boolean;
  fallbackFocusRef: RefObject<HTMLElement>;
  pending: boolean;
  hasError: boolean;
  onSubmit: (submission: BetaSurveySubmission) => void;
}

export function BetaSurveyDialog({ accountId, allowAutoOpen, fallbackFocusRef, pending, hasError, onSubmit }: BetaSurveyDialogProps) {
  const { t } = useTranslation('home');
  const questionTitleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const presentedHere = useRef(false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [answers, setAnswers] = useState<BetaSurveyAnswers>({});
  const presentedKey = `canvas:beta-survey:shown:v1:${accountId}`;
  const question = questions[step] ?? 'role';
  const selected = answers[question];
  const lastStep = step === questions.length - 1;
  const hasAnswer = Object.values(answers).some(Boolean);

  useEffect(() => {
    if (!allowAutoOpen || presentedHere.current) return;
    try {
      if (sessionStorage.getItem(presentedKey)) return;
    } catch { /* The in-memory marker still prevents repeats. */ }
    let active = true;
    void hasGuestCanvas().then(exists => {
      if (active && !exists && !presentedHere.current) setOpen(true);
    }).catch(() => { /* The survey can still be opened from Home. */ });
    return () => { active = false; };
  }, [allowAutoOpen, presentedKey]);

  useEffect(() => {
    if (!open) return;
    presentedHere.current = true;
    try { sessionStorage.setItem(presentedKey, '1'); } catch { /* Storage is optional. */ }
  }, [open, presentedKey]);

  useLayoutEffect(() => {
    if (!open) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    titleRef.current?.focus({ preventScroll: true });
  }, [open, step]);

  function move(offset: -1 | 1) {
    setDirection(offset === 1 ? 'forward' : 'back');
    setStep(current => Math.max(0, Math.min(questions.length - 1, current + offset)));
  }

  function clearAnswer() {
    setAnswers(previous => {
      const next = { ...previous };
      delete next[question];
      return next;
    });
  }

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!lastStep) {
      move(1);
      return;
    }
    onSubmit(hasAnswer ? { skipped: false, answers } : { skipped: true });
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
      <DialogTrigger asChild>
        <Button ref={triggerRef} type="button" variant="outline" size="sm">{t('beta.survey.open')}</Button>
      </DialogTrigger>
      <DialogContent
        size="xl"
        showCloseButton={false}
        className="border"
        data-beta-survey-dialog
        overlayClassName="bg-[var(--color-surface-overlay)] backdrop-blur-[2px] motion-reduce:!animate-none"
        onOpenAutoFocus={event => {
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={event => {
          const target = triggerRef.current?.isConnected ? triggerRef.current : fallbackFocusRef.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus({ preventScroll: true });
          }
        }}
      >
        <form onSubmit={advance} className="flex max-h-[calc(85dvh_-_1.5rem_-_env(safe-area-inset-bottom))] min-h-0 flex-1 flex-col min-[769px]:max-h-none">
          <DialogHeader className="shrink-0 gap-3 px-5 pb-4 pt-2 min-[769px]:px-8 min-[769px]:pt-5">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="text-sm font-semibold">{t('beta.survey.title')}</DialogTitle>
              <div className="flex items-center gap-0.5">
                <Button type="button" variant="ghost" size="sm" className="text-[var(--color-text-secondary)]" disabled={pending} onClick={() => onSubmit({ skipped: true })}>
                  {t('beta.survey.skip')}
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t('beta.survey.close')} disabled={pending} onClick={() => setOpen(false)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div role="progressbar" aria-label={t('beta.survey.progress')} aria-valuemin={1} aria-valuemax={questions.length} aria-valuenow={step + 1} className="flex flex-1 gap-1.5">
                {questions.map((item, index) => (
                  <span key={item} aria-hidden="true" className={cn('h-1 flex-1 rounded-full motion-safe:transition-colors motion-safe:duration-200', index <= step ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-border-strong)]')} />
                ))}
              </div>
              <span aria-hidden="true" className="text-xs font-medium tabular-nums text-[var(--color-text-secondary)]">{step + 1} / {questions.length}</span>
            </div>
          </DialogHeader>

          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 min-[769px]:px-8 min-[769px]:py-7">
            <div key={question} data-survey-direction={direction} className="min-[769px]:min-h-[18rem]">
              <h3 id={questionTitleId} ref={titleRef} tabIndex={-1} className="text-[1.55rem] font-semibold leading-tight tracking-tight text-[var(--color-text-primary)] focus:outline-none min-[769px]:text-[1.9rem]">
                {t(`beta.survey.questions.${question}.label`)}
              </h3>
              <DialogDescription className="mt-2 text-xs leading-relaxed min-[769px]:text-sm">{t('beta.survey.description')}</DialogDescription>
              <fieldset aria-labelledby={questionTitleId} className="mt-4 grid min-w-0 gap-2 min-[769px]:mt-5 min-[769px]:grid-cols-2 min-[769px]:gap-2.5" disabled={pending}>
                {betaSurveyOptions[question].map(option => (
                  <label key={option} className={cn(
                    'relative flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-3.5 py-2 text-sm leading-snug text-[var(--color-text-primary)]',
                    'hover:border-[var(--color-border-strong)] motion-safe:transition-colors',
                    'has-[:checked]:border-[var(--color-button-selected-border)] has-[:checked]:bg-[var(--color-button-selected)] has-[:checked]:text-[var(--color-button-selected-foreground)]',
                    'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-button-focus)]',
                  )}>
                    <input type="radio" name={questionTitleId} value={option} checked={option === selected} className="peer sr-only" onChange={() => setAnswers(previous => ({ ...previous, [question]: option }))} />
                    <span>{t(`beta.survey.questions.${question}.options.${option}`)}</span>
                    <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-[var(--color-border-strong)] text-transparent peer-checked:border-[var(--color-primary)] peer-checked:bg-[var(--color-primary-badge-bg)] peer-checked:text-[var(--color-primary)]">
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                  </label>
                ))}
              </fieldset>
              {selected && (
                <Button type="button" variant="link" size="xs" className="mt-1.5 px-0 text-[var(--color-text-secondary)]" disabled={pending} onClick={clearAnswer}>
                  {t('beta.survey.clear')}
                </Button>
              )}
            </div>
          </div>

          <DialogFooter className="shrink-0 flex-col items-stretch gap-2 px-5 pb-3 pt-3 min-[769px]:px-8 min-[769px]:pb-4">
            {hasError && <p role="alert" className="text-sm text-error-500">{t('beta.survey.error')}</p>}
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="md" className="-ml-2 px-2" disabled={step === 0 || pending} onClick={() => move(-1)}>
                <ArrowLeft aria-hidden="true" />{t('beta.survey.back')}
              </Button>
              <Button type="submit" variant={selected || (lastStep && hasAnswer) ? 'primary' : 'outline'} size="md" isLoading={pending}>
                {lastStep ? t(hasAnswer ? 'beta.survey.submit' : 'beta.survey.finish') : t(selected ? 'beta.survey.next' : 'beta.survey.skipQuestion')}
                <ArrowRight aria-hidden="true" />
              </Button>
            </div>
            <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="self-start text-xs text-[var(--color-text-secondary)] underline underline-offset-2">
              {t('beta.survey.privacy')}
            </Link>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
