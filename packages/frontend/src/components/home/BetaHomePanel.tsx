import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic } from 'lucide-react';
import { Button, Input, Label } from '@d-sket/design-system';
import { normalizeBetaCoupon } from '@/lib/betaCoupon';
import { useBetaHomeVM } from '@/hooks/mvvm/useBetaHomeVM';
import { BetaSurveyDialog } from './BetaSurveyDialog';

const panelClass = 'rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] p-4 shadow-sm backdrop-blur-xl sm:p-5';

interface BetaHomePanelProps {
  allowSurveyAutoOpen: boolean;
  homeFocusRef: RefObject<HTMLElement>;
}

export function BetaHomePanel({ allowSurveyAutoOpen, homeFocusRef }: BetaHomePanelProps) {
  const { t, i18n } = useTranslation('home');
  const titleId = useId();
  const couponId = useId();
  const meetingButtonRef = useRef<HTMLButtonElement>(null);
  const vm = useBetaHomeVM();
  const [couponInput, setCouponInput] = useState('');
  const [couponInputInvalid, setCouponInputInvalid] = useState(false);
  const status = vm.status;
  if (!status) return null;

  const surveyAccountId = status.surveyStatus === 'pending' ? vm.accountId : undefined;
  const canOpenMeeting = status.enabled && status.remainingSeconds > 0 && !vm.couponPending && !vm.meetingPending;
  const survey = surveyAccountId ? (
    <BetaSurveyDialog
      key={surveyAccountId}
      accountId={surveyAccountId}
      allowAutoOpen={allowSurveyAutoOpen && !vm.couponPending && !vm.meetingPending}
      fallbackFocusRef={canOpenMeeting ? meetingButtonRef : homeFocusRef}
      pending={vm.surveyPending}
      hasError={vm.surveyError}
      onSubmit={vm.submitSurvey}
    />
  ) : null;

  if (!status.enabled) {
    return survey && (
      <section aria-labelledby={titleId} className={`${panelClass} mb-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-[var(--color-text-primary)]">{t('beta.survey.title')}</h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t('beta.survey.description')}</p>
        </div>
        {survey}
      </section>
    );
  }

  const remaining = Math.floor(status.remainingSeconds / 60);
  const seconds = status.remainingSeconds % 60;
  const total = Math.ceil(status.totalSeconds / 60);
  const expires = status.expiresAt ? new Date(status.expiresAt) : null;
  const expiryLabel = expires && Number.isFinite(expires.getTime())
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }).format(expires)
    : undefined;

  function submitCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = normalizeBetaCoupon(couponInput);
    setCouponInputInvalid(!code);
    if (code) vm.redeemCoupon(code);
  }

  return (
    <div className="mb-5 space-y-3">
      <section aria-labelledby={titleId} className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-[var(--color-text-primary)]">{t('beta.title')}</h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              {seconds
                ? t('beta.remainingWithSeconds', { remaining, seconds, total })
                : t('beta.remaining', { remaining, total })}
              {expiryLabel && <span className="ml-3">{t('beta.expires', { date: expiryLabel })}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {survey}
            <Button
              ref={meetingButtonRef}
              variant="primary"
              size="sm"
              className="gap-2"
              disabled={status.remainingSeconds <= 0 || vm.couponPending}
              isLoading={vm.meetingPending}
              onClick={vm.openMeeting}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              {t('beta.openMeeting')}
            </Button>
          </div>
        </div>
        {vm.meetingError && <p role="alert" className="mt-2 text-sm text-error-500">{t('beta.meetingError')}</p>}

        {!status.couponRedeemed && (
          <form onSubmit={submitCoupon} className="mt-4 w-full max-w-md">
            <Label htmlFor={couponId}>{t('beta.couponLabel')}</Label>
            <div className="mt-1.5 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  id={couponId}
                  value={couponInput}
                  onChange={(event) => {
                    setCouponInput(event.currentTarget.value);
                    setCouponInputInvalid(false);
                    vm.clearCouponFeedback();
                  }}
                  error={couponInputInvalid ? t('beta.couponErrors.format') : undefined}
                  disabled={vm.couponPending}
                  autoComplete="off"
                  maxLength={32}
                />
              </div>
              <Button type="submit" variant="outline" size="md" className="shrink-0" isLoading={vm.couponPending} disabled={!couponInput.trim()}>
                {t('beta.redeem')}
              </Button>
            </div>
          </form>
        )}
        {status.couponRedeemed && (
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]" role="status">
            {t(vm.couponApplied ? 'beta.couponApplied' : 'beta.couponRedeemed')}
          </p>
        )}
        {vm.couponError && !status.couponRedeemed && (
          <p role="alert" className="mt-2 text-sm text-error-500">{t(vm.couponError)}</p>
        )}
        {vm.showRetryCouponLink && (
          <Button variant="ghost" size="sm" className="mt-1" onClick={vm.retryCouponLink}>
            {t('beta.retryCoupon')}
          </Button>
        )}
      </section>

    </div>
  );
}
