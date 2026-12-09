/**
 * MeetingOptions — 회의 옵션 체크박스 섹션
 *
 * 전사본 저장과 AI 요약 토글을 포함합니다.
 * Diarization 옵션이 추가될 경우 이 컴포넌트에서 관리합니다.
 */

import { useTranslation } from 'react-i18next';
import { FileText, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Label } from '@d-sket/design-system';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

function OptionCheckbox({ checked, onChange, disabled }: CheckboxProps) {
  return (
    <div className="relative mt-0.5 flex-shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => !disabled && onChange(e.target.checked)}
        disabled={disabled}
        className="sr-only"
      />
      <div
        className={cn(
          'h-4 w-4 rounded border-2 transition-colors',
          checked
            ? 'border-primary-500 bg-primary-500'
            : 'border-[var(--color-border)] bg-transparent'
        )}
      >
        {checked && (
          <svg className="h-3 w-3 text-white" viewBox="0 0 12 12" fill="none">
            <path
              d="M2 6l3 3 5-5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}

export interface MeetingOptionsProps {
  transcriptEnabled: boolean;
  onTranscriptChange: (enabled: boolean) => void;
  sttSupported: boolean;
  summaryEnabled: boolean;
  onSummaryChange: (enabled: boolean) => void;
  summaryDisabled?: boolean;
  summaryDisabledReason?: string;
  showSummaryCredit?: boolean;
}

export function MeetingOptions({
  transcriptEnabled,
  onTranscriptChange,
  sttSupported,
  summaryEnabled,
  onSummaryChange,
  summaryDisabled,
  summaryDisabledReason,
  showSummaryCredit = true,
}: MeetingOptionsProps) {
  const { t: tm } = useTranslation('meeting');

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium text-[var(--color-text-primary)]">
        {tm('startDialog.optionsLabel')}
      </Label>

      {/* Transcript option */}
      <label
        className={cn(
          'flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3 transition-colors',
          sttSupported
            ? 'cursor-pointer hover:bg-[var(--color-hover)]'
            : 'cursor-not-allowed opacity-50'
        )}
      >
        <OptionCheckbox
          checked={transcriptEnabled}
          onChange={onTranscriptChange}
          disabled={!sttSupported}
        />
        <div className="flex-1">
          <div className="flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-[var(--color-text-secondary)]" />
            <span className="text-sm font-medium text-[var(--color-text-primary)]">
              {tm('startDialog.transcript.label')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">
            {tm('startDialog.transcript.description')}
          </p>
        </div>
      </label>

      {/* AI Summary option — #70: disabled when credits insufficient or Free+no BYOK */}
      <label
        className={cn(
          'flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3 transition-colors',
          summaryDisabled
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:bg-[var(--color-hover)]'
        )}
      >
        <OptionCheckbox
          checked={summaryEnabled && !summaryDisabled}
          onChange={onSummaryChange}
          disabled={summaryDisabled}
        />
        <div className="flex-1">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[var(--color-text-secondary)]" />
            <span className="text-sm font-medium text-[var(--color-text-primary)]">
              {tm('startDialog.summary.label')}
            </span>
            {showSummaryCredit && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                {tm('startDialog.summary.creditBadge')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">
            {summaryDisabled && summaryDisabledReason
              ? summaryDisabledReason
              : tm('startDialog.summary.description')}
          </p>
        </div>
      </label>
    </div>
  );
}
