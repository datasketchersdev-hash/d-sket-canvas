/**
 * ProviderModelSelector
 * AI-BYOK-002: 프로바이더/모델 선택 UI
 * - "기본(서버)" + 등록된 BYOK 프로바이더 라디오 그룹
 * - 프로바이더 선택 시 해당 모델 드롭다운 표시
 * - 미등록 프로바이더는 disabled + "키 미등록" 뱃지
 */

import { useCallback } from 'react';
import { cn } from '@/lib/utils';
import {
  ALL_PROVIDERS,
  PROVIDER_MODELS,
  PROVIDER_INFO,
  getDefaultModel,
  type AIProvider,
} from '@/lib/ai/providerModels';

export interface ProviderModelSelectorProps {
  provider: AIProvider | 'default';
  model: string | null;
  onProviderChange: (provider: AIProvider | 'default') => void;
  onModelChange: (model: string) => void;
  /** useAiKeys().keys에서 추출한 등록된 프로바이더 목록 */
  registeredProviders: AIProvider[];
  disabled?: boolean;
  language?: string;
}

export function ProviderModelSelector({
  provider,
  model,
  onProviderChange,
  onModelChange,
  registeredProviders,
  disabled = false,
  language = 'en',
}: ProviderModelSelectorProps) {
  const isKo = language === 'ko';

  const handleProviderChange = useCallback(
    (next: AIProvider | 'default') => {
      onProviderChange(next);
      // 프로바이더 변경 시 해당 프로바이더의 기본 모델로 자동 설정
      if (next !== 'default') {
        onModelChange(getDefaultModel(next));
      }
    },
    [onProviderChange, onModelChange],
  );

  const selectedModels = provider !== 'default' ? PROVIDER_MODELS[provider] : [];

  return (
    <div className="space-y-2.5">
      {/* 프로바이더 라디오 그룹 */}
      <div
        role="radiogroup"
        aria-label={isKo ? 'AI 프로바이더' : 'AI Provider'}
        className="flex flex-wrap gap-1.5"
      >
        {/* 기본(서버) 옵션 */}
        <ProviderRadioButton
          id="provider-default"
          value="default"
          selected={provider === 'default'}
          label={isKo ? '서버 기본' : 'Default'}
          available={true}
          disabled={disabled}
          onChange={handleProviderChange}
        />

        {/* BYOK 프로바이더 목록 */}
        {ALL_PROVIDERS.map((p) => {
          const isRegistered = registeredProviders.includes(p);
          const info = PROVIDER_INFO[p];
          return (
            <ProviderRadioButton
              key={p}
              id={`provider-${p}`}
              value={p}
              selected={provider === p}
              label={info.label}
              available={isRegistered}
              disabled={disabled || !isRegistered}
              onChange={handleProviderChange}
              unregisteredLabel={isKo ? '키 미등록' : 'No key'}
            />
          );
        })}
      </div>

      {/* 모델 드롭다운 — 기본(서버) 선택 시 숨김 */}
      {provider !== 'default' && selectedModels.length > 0 && (
        <div>
          <label
            htmlFor="model-select"
            className="sr-only"
          >
            {isKo ? '모델 선택' : 'Select model'}
          </label>
          <select
            id="model-select"
            value={model ?? selectedModels[0]?.id ?? ''}
            onChange={(e) => onModelChange(e.target.value)}
            disabled={disabled}
            className={cn(
              'w-full rounded-md border border-[var(--color-border)]',
              'bg-[var(--color-surface)] text-[var(--color-text-primary)]',
              'px-2.5 py-1.5 text-xs',
              'focus:outline-none',
              'transition-colors',
              disabled && 'opacity-50 cursor-not-allowed',
            )}
          >
            {selectedModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
                {m.description ? ` — ${m.description}` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

// ─── 내부 라디오 버튼 컴포넌트 ──────────────────────────────────────────────

interface ProviderRadioButtonProps {
  id: string;
  value: AIProvider | 'default';
  selected: boolean;
  label: string;
  available: boolean;
  disabled: boolean;
  onChange: (value: AIProvider | 'default') => void;
  unregisteredLabel?: string;
}

function ProviderRadioButton({
  id,
  value,
  selected,
  label,
  available,
  disabled,
  onChange,
  unregisteredLabel,
}: ProviderRadioButtonProps) {
  return (
    <button
      id={id}
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={() => !disabled && onChange(value)}
      className={cn(
        'relative flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium',
        'transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:[outline-color:var(--color-button-focus)]',
        selected
          ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
          : available
          ? [
              'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)]',
              'hover:border-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]',
            ]
          : 'border-[var(--color-border)] bg-[var(--color-hover)] text-[var(--color-text-disabled,var(--color-text-tertiary))] cursor-not-allowed opacity-60',
      )}
    >
      <span>{label}</span>
      {!available && unregisteredLabel && (
        <span
          className={cn(
            'rounded px-1 py-0.5 text-[9px] font-semibold leading-none',
            'bg-[var(--color-border)] text-[var(--color-text-tertiary)]',
          )}
        >
          {unregisteredLabel}
        </span>
      )}
    </button>
  );
}

export default ProviderModelSelector;
