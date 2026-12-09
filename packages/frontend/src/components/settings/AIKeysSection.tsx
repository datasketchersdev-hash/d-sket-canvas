/**
 * AI BYOK (Bring Your Own Key) Settings Section
 * AI-BYOK-001: 사용자 AI API Key 등록/조회/삭제
 *
 * polish: a11y 강화, 에러 핸들링, 유효성 검증, autocomplete
 */

import { useState, useId } from 'react';
import { useTabKeyboard } from '@/hooks/useTabKeyboard';
import { useTranslation } from 'react-i18next';
import {
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  ShieldCheck,
  Settings2,
} from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useAIKeysSectionVM } from '@/hooks/mvvm/useAIKeysSectionVM';
import { useByokDefaultsVM } from '@/hooks/mvvm/useByokDefaultsVM';
import { useAiKeys } from '@/hooks/useAiKeys';
import { type AIProvider } from '@/lib/api/aiKeys';
import { PROVIDER_INFO, type AIProvider as ProviderModelAIProvider } from '@/lib/ai/providerModels';
import { toast } from '@/hooks/mvvm/useToastVM';

// ─── Provider 메타 ──────────────────────────────────────────────────────────

interface ProviderMeta {
  id: AIProvider;
  label: string;
  placeholder: string;
  docsUrl: string;
  /** 최소 키 길이 검증 — 너무 짧은 값 저장 방지 */
  minKeyLength: number;
  /** 브랜드 컬러 — active 탭 border/text accent용 */
  brandColor: string;
  brandColorDark: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: 'anthropic',
    label: 'Anthropic',
    placeholder: 'sk-ant-api03-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    minKeyLength: 40,
    brandColor: '#D97757',
    brandColorDark: '#E8967A',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    placeholder: 'sk-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    minKeyLength: 20,
    brandColor: '#10A37F',
    brandColorDark: '#1DC98F',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    placeholder: 'AIza...',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    minKeyLength: 20,
    brandColor: '#4285F4',
    brandColorDark: '#6FA8F7',
  },
];

// ─── 에러 메시지 매핑 ────────────────────────────────────────────────────────

function resolveErrorMessage(e: unknown, t: (key: string) => string): string {
  if (e instanceof Error) {
    const msg = e.message.toLowerCase();
    if (msg.includes('401') || msg.includes('unauthorized')) return t('aiKeys.error.unauthorized');
    if (msg.includes('429') || msg.includes('too many')) return t('aiKeys.error.tooMany');
    if (msg.includes('400') || msg.includes('invalid') || msg.includes('bad request'))
      return t('aiKeys.error.invalid');
    if (msg.includes('409') || msg.includes('conflict') || msg.includes('already'))
      return t('aiKeys.error.conflict');
    if (msg.includes('network') || msg.includes('fetch')) return t('aiKeys.error.network');
    return e.message;
  }
  return t('aiKeys.error.unknown');
}

// ─── 단일 Provider 행 ────────────────────────────────────────────────────────

interface ProviderRowProps {
  provider: ProviderMeta;
  maskedKey?: string;
  onSave: (apiKey: string) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}

function ProviderRow({ provider, maskedKey, onSave, onDelete }: ProviderRowProps) {
  const { t } = useTranslation('settings');
  const inputId = useId();
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isInputValid = inputKey.trim().length >= provider.minKeyLength;

  const handleSave = async () => {
    if (!isInputValid) {
      setError(t('aiKeys.minLength', { count: provider.minKeyLength }));
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(false);
    try {
      await onSave(inputKey.trim());
      setInputKey('');
      setSuccess(true);
      setTimeout(() => setSuccess(false), 4000);
    } catch (e) {
      const message = resolveErrorMessage(e, t);
      setError(message);
      toast.error(t('aiKeys.saveFailed', { defaultValue: 'Failed to save key' }), message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    setError(null);
    setConfirmDelete(false);
    try {
      await onDelete();
    } catch (e) {
      const message = resolveErrorMessage(e, t);
      setError(message);
      toast.error(t('aiKeys.deleteFailed', { defaultValue: 'Failed to delete key' }), message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-3">
      {maskedKey ? (
        // ── 등록된 키 표시 ──
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="flex-1 flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2">
              <ShieldCheck className="h-4 w-4 text-success-500 shrink-0" aria-hidden="true" />
              <span
                className="flex-1 text-sm font-mono text-[var(--color-text-primary)]"
                aria-label={t('aiKeys.maskedLabel', { provider: provider.label })}
                data-testid={`ai-key-masked-${provider.id}`}
              >
                {maskedKey}
              </span>
              <CheckCircle2 className="h-4 w-4 text-success-500 shrink-0" aria-hidden="true" />
            </div>

            {confirmDelete ? (
              // 삭제 확인 버튼
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant="ghost"
                  size="lg"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                >
                  {t('aiKeys.cancel')}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleDeleteConfirm}
                  isLoading={deleting}
                  disabled={deleting}
                  className="text-error-500 hover:border-error-400 hover:bg-error-50 dark:hover:bg-error-950"
                  aria-label={t('aiKeys.confirmDeleteLabel', { provider: provider.label })}
                  data-testid={`ai-key-confirm-delete-${provider.id}`}
                >
                  {!deleting && <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" />}
                  {t('aiKeys.confirm')}
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="lg"
                onClick={() => setConfirmDelete(true)}
                disabled={deleting}
                className="text-error-500 hover:border-error-400 hover:bg-error-50 dark:hover:bg-error-950 shrink-0"
                aria-label={t('aiKeys.deleteLabel', { provider: provider.label })}
                data-testid={`ai-key-delete-${provider.id}`}
              >
                <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" />
                {t('aiKeys.delete')}
              </Button>
            )}
          </div>

          {confirmDelete && (
            <p className="text-xs text-warning-600 dark:text-warning-400" role="alert">
              ⚠️ {t('aiKeys.deleteWarning')}
            </p>
          )}
        </div>
      ) : (
        // ── 미등록: 입력 폼 ──
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor={inputId} className="sr-only">
              {t('aiKeys.inputLabel', { provider: provider.label })}
            </label>
            <input
              id={inputId}
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => {
                setInputKey(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && isInputValid && handleSave()}
              placeholder={provider.placeholder}
              autoComplete="new-password"
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby={error ? `${inputId}-error` : undefined}
              data-testid={`ai-key-input-${provider.id}`}
              className={cn(
                'w-full rounded-lg border bg-[var(--color-background)]',
                'px-3 py-2 pr-10 text-sm font-mono text-[var(--color-text-primary)]',
                'placeholder:text-[var(--color-text-tertiary)]',
                'focus:outline-none',
                error
                  ? 'border-error-500 focus:border-error-500'
                  : 'border-[var(--color-border)] focus:border-[var(--color-border-strong)]',
                'transition-colors'
              )}
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] p-1 rounded"
              aria-label={showKey ? t('aiKeys.hideKey') : t('aiKeys.showKey')}
              data-testid={`ai-key-toggle-${provider.id}`}
            >
              {showKey ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSave}
            isLoading={saving}
            disabled={saving || !isInputValid}
            className="shrink-0"
            title={
              !isInputValid ? t('aiKeys.minLength', { count: provider.minKeyLength }) : undefined
            }
            data-testid={`ai-key-save-${provider.id}`}
          >
            {t('aiKeys.save')}
          </Button>
        </div>
      )}

      {/* 힌트 — 외부 링크 */}
      {!maskedKey && (
        <a
          href={provider.docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-primary-500 hover:text-primary-600 hover:underline"
          aria-label={`${t('aiKeys.getKey', { provider: provider.label })} (${t('aiKeys.save')})`}
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          {t(`aiKeys.providers.${provider.id}.hint`)}
        </a>
      )}

      {/* Anthropic OAuth 토큰 경고 */}
      {!maskedKey && provider.id === 'anthropic' && (
        <p className="text-[10px] text-[var(--color-text-tertiary)] leading-relaxed">
          {t('aiKeys.providers.anthropic.oauthWarning')}
        </p>
      )}

      {/* 피드백 — aria-live로 스크린리더 접근성 */}
      <div aria-live="polite" aria-atomic="true" className="min-h-[1rem]">
        {success && (
          <div className="flex items-center gap-1.5 text-xs text-success-600 dark:text-success-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('aiKeys.saved')}</span>
          </div>
        )}
        {error && (
          <div
            id={`${inputId}-error`}
            className="flex items-center gap-1.5 text-xs text-error-600 dark:text-error-400"
            role="alert"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 기본 AI 설정 서브섹션 ────────────────────────────────────────────────────

interface DefaultAISettingsProps {
  registeredProviders: AIProvider[];
}

function DefaultAISettings({ registeredProviders }: DefaultAISettingsProps) {
  const { t } = useTranslation('settings');
  const {
    localProvider,
    localModel,
    saved,
    modelsForProvider,
    handleProviderChange,
    setLocalModel,
    handleSave,
  } = useByokDefaultsVM({ registeredProviders });

  return (
    <div className="mt-6 pt-5 border-t border-[var(--color-border)]">
      <div className="flex items-center gap-2 mb-4">
        <Settings2 className="h-4 w-4 text-[var(--color-text-secondary)]" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
          {t('aiKeys.defaultSettings.title')}
        </h3>
      </div>
      <p className="text-xs text-[var(--color-text-secondary)] mb-4">
        {t('aiKeys.defaultSettings.description')}
      </p>

      <div className="space-y-3">
        {/* 기본 프로바이더 드롭다운 */}
        <div className="flex items-center gap-3">
          <label className="w-28 shrink-0 text-xs text-[var(--color-text-secondary)]">
            {t('aiKeys.defaultSettings.provider')}
          </label>
          <select
            value={localProvider}
            onChange={(e) => handleProviderChange(e.target.value)}
            className={cn(
              'flex-1 rounded-lg border border-[var(--color-border)]',
              'bg-[var(--color-background)] px-3 py-1.5 text-sm',
              'text-[var(--color-text-primary)]',
              'focus:outline-none focus:border-[var(--color-border-strong)]',
              'transition-colors'
            )}
          >
            {registeredProviders.map((pid) => (
              <option key={pid} value={pid}>
                {PROVIDER_INFO[pid as ProviderModelAIProvider]?.label ?? pid}
              </option>
            ))}
          </select>
        </div>

        {/* 기본 모델 드롭다운 */}
        <div className="flex items-center gap-3">
          <label className="w-28 shrink-0 text-xs text-[var(--color-text-secondary)]">
            {t('aiKeys.defaultSettings.model')}
          </label>
          <select
            value={localModel}
            onChange={(e) => setLocalModel(e.target.value)}
            disabled={modelsForProvider.length === 0}
            className={cn(
              'flex-1 rounded-lg border border-[var(--color-border)]',
              'bg-[var(--color-background)] px-3 py-1.5 text-sm',
              'text-[var(--color-text-primary)]',
              'focus:outline-none focus:border-[var(--color-border-strong)]',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              'transition-colors'
            )}
          >
            {modelsForProvider.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
                {m.description ? ` — ${m.description}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* 저장 버튼 + 피드백 */}
        <div className="flex items-center justify-between pt-1">
          <div aria-live="polite" aria-atomic="true" className="min-h-[1rem]">
            {saved && (
              <div className="flex items-center gap-1.5 text-xs text-success-600 dark:text-success-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('aiKeys.defaultSettings.saved')}</span>
              </div>
            )}
          </div>
          <Button
            variant="primary"
            size="lg"
            onClick={handleSave}
            disabled={!localProvider || !localModel}
          >
            {t('aiKeys.defaultSettings.save')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── 메인 섹션 ───────────────────────────────────────────────────────────────

export function AIKeysSection() {
  const { t } = useTranslation('settings');
  const [activeTab, setActiveTab] = useState<AIProvider>('anthropic');
  const { isDark } = useAIKeysSectionVM();
  const { keys, isLoading, registerKey, removeKey } = useAiKeys();

  // #546: WAI-ARIA Tabs Pattern → useTabKeyboard 공통 훅으로 추출
  const { tabRefs: providerTabRefs, handleKeyDown: handleTabKeyDown } = useTabKeyboard({
    tabs: PROVIDERS,
    activeTab,
    onTabChange: setActiveTab,
  });

  const getKeyForProvider = (id: AIProvider) => keys.find((k) => k.provider === id)?.maskedKey;

  return (
    <section
      data-testid="ai-keys-section"
      className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6"
      aria-labelledby="ai-keys-section-title"
    >
      {/* 섹션 헤더 */}
      <div className="flex items-center gap-2 mb-1">
        <KeyRound className="h-5 w-5 text-[var(--color-text-secondary)]" aria-hidden="true" />
        <h2
          id="ai-keys-section-title"
          className="text-lg font-semibold text-[var(--color-text-primary)]"
        >
          {t('aiKeys.title')}
        </h2>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)] mb-5">{t('aiKeys.description')}</p>

      {/* Provider 탭 — role="tablist" */}
      <div
        role="tablist"
        aria-label={t('aiKeys.providerSelect')}
        className="flex gap-1 mb-5 border-b border-[var(--color-border)]"
      >
        {PROVIDERS.map((p) => {
          const registered = !!getKeyForProvider(p.id);
          const isActive = activeTab === p.id;
          return (
            <button
              key={p.id}
              ref={(el) => {
                providerTabRefs.current[PROVIDERS.indexOf(p)] = el;
              }}
              role="tab"
              aria-selected={isActive}
              aria-controls={`tab-panel-${p.id}`}
              id={`tab-${p.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveTab(p.id)}
              onKeyDown={(e) => handleTabKeyDown(e, PROVIDERS.indexOf(p))}
              data-testid={`ai-key-tab-${p.id}`}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors',
                isActive
                  ? 'text-[var(--color-text-primary)]'
                  : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              )}
              style={
                isActive
                  ? {
                      borderColor: isDark ? p.brandColorDark : p.brandColor,
                      color: isDark ? p.brandColorDark : p.brandColor,
                    }
                  : undefined
              }
            >
              {p.label}
              {registered && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-success-500"
                  aria-label={t('aiKeys.connected')}
                  title={t('aiKeys.keyRegistered')}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 탭 콘텐츠 */}
      {isLoading ? (
        <div
          className="flex items-center gap-2 py-4 text-sm text-[var(--color-text-tertiary)]"
          role="status"
          aria-label={t('aiKeys.loading')}
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{t('aiKeys.loading')}</span>
        </div>
      ) : (
        PROVIDERS.filter((p) => p.id === activeTab).map((provider) => (
          <div
            key={provider.id}
            id={`tab-panel-${provider.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${provider.id}`}
            data-testid={`ai-key-panel-${provider.id}`}
          >
            <ProviderRow
              provider={provider}
              maskedKey={getKeyForProvider(provider.id)}
              onSave={(apiKey) => registerKey({ provider: provider.id, apiKey })}
              onDelete={() => removeKey(provider.id)}
            />
          </div>
        ))
      )}

      {/* 고지 문구 */}
      <p className="text-[10px] text-[var(--color-text-tertiary)] mt-3 leading-relaxed">
        {t('aiKeys.disclaimer')}
      </p>

      {/* 기본 AI 설정 서브섹션 — 키가 1개 이상 등록된 경우에만 표시 */}
      {!isLoading && keys.length > 0 && (
        <DefaultAISettings registeredProviders={keys.map((k) => k.provider)} />
      )}
    </section>
  );
}
