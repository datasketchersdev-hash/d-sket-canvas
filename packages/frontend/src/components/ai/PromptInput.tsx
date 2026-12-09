/**
 * Prompt Input Component
 * Textarea with character count for AI generation prompts
 */

import { AlertCircle } from 'lucide-react';

import { cn } from '@/lib/utils';

interface PromptInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  minLength?: number;
  disabled?: boolean;
  error?: string;
  className?: string;
  rows?: number;
}

/**
 * PromptInput - Textarea for AI generation prompts
 */
export default function PromptInput({
  value,
  onChange,
  placeholder = 'Describe what you want to create...',
  maxLength = 2000,
  minLength = 10,
  disabled = false,
  error,
  className,
  rows = 4,
}: PromptInputProps) {
  const safeValue = value ?? '';
  const charCount = safeValue.length;
  const isOverLimit = charCount > maxLength;
  const isTooShort = charCount > 0 && charCount < minLength;
  const hasError = !!error || isOverLimit || isTooShort;

  const getCharCountColor = () => {
    if (isOverLimit) return 'text-error-500';
    if (charCount > maxLength * 0.9) return 'text-warning-500';
    return 'text-[var(--color-text-tertiary)]';
  };

  const getValidationMessage = () => {
    if (error) return error;
    if (isOverLimit) return `Prompt exceeds maximum length of ${maxLength} characters`;
    if (isTooShort) return `Prompt must be at least ${minLength} characters`;
    return null;
  };

  return (
    <div className={cn('relative', className)}>
      <textarea
        value={safeValue}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        rows={rows}
        maxLength={maxLength + 100} // Allow slightly over for UX
        data-testid="ai-prompt-input"
        className={cn(
          'w-full rounded-lg border bg-[var(--color-surface)] px-3 py-2 text-sm',
          'placeholder:text-[var(--color-text-tertiary)]',
          'focus:outline-none',
          'resize-none transition-colors',
          hasError
            ? 'border-error-500 focus:border-error-500'
            : 'border-[var(--color-border)] focus:border-[var(--color-border-strong)]',
          disabled && 'cursor-not-allowed opacity-50'
        )}
        aria-invalid={hasError}
        aria-describedby={hasError ? 'prompt-error' : undefined}
      />

      {/* Character count */}
      <div className="mt-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {getValidationMessage() && (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-error-500" />
              <span id="prompt-error" className="text-xs text-error-500" role="alert">
                {getValidationMessage()}
              </span>
            </>
          )}
        </div>
        <span className={cn('text-xs', getCharCountColor())}>
          {charCount.toLocaleString()} / {maxLength.toLocaleString()}
        </span>
      </div>
    </div>
  );
}

/**
 * Helper suggestions for prompts
 */
import type { Language } from '@/types/ai';

interface PromptSuggestionsProps {
  onSelect: (suggestion: string) => void;
  language?: Language;
}

const suggestions: Record<Language, string[]> = {
  en: [
    'Include main components and their relationships',
    'Add decision points and branches',
    'Show the timeline with milestones',
    'Highlight key dependencies',
  ],
  ko: [
    '주요 구성요소와 관계 포함',
    '의사결정 지점과 분기 추가',
    '마일스톤 포함 타임라인 표시',
    '핵심 의존성 강조',
  ],
  ja: [
    '主要コンポーネントと関係を含める',
    '意思決定ポイントと分岐を追加',
    'マイルストーン付きタイムラインを表示',
    '主要な依存関係を強調',
  ],
  zh: [
    '包含主要组件及其关系',
    '添加决策点和分支',
    '显示带里程碑的时间线',
    '突出显示关键依赖项',
  ],
  es: [
    'Incluir componentes principales y sus relaciones',
    'Agregar puntos de decision y ramificaciones',
    'Mostrar la linea de tiempo con hitos',
    'Destacar dependencias clave',
  ],
  fr: [
    'Inclure les composants principaux et leurs relations',
    'Ajouter des points de decision et des branches',
    'Afficher la chronologie avec les jalons',
    'Mettre en evidence les dependances cles',
  ],
  de: [
    'Hauptkomponenten und ihre Beziehungen einschliessen',
    'Entscheidungspunkte und Verzweigungen hinzufugen',
    'Zeitachse mit Meilensteinen anzeigen',
    'Wichtige Abhangigkeiten hervorheben',
  ],
};

export function PromptSuggestions({
  onSelect,
  language = 'en',
}: PromptSuggestionsProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {suggestions[language].map((suggestion, index) => (
        <button
          key={index}
          type="button"
          onClick={() => onSelect(suggestion)}
          className={cn(
            'rounded-full border border-[var(--color-border)] px-2.5 py-1 text-xs',
            'text-[var(--color-text-secondary)]',
            'hover:border-primary-300 hover:bg-[var(--color-hover)] hover:text-primary-600',
            'focus:outline-none',
            'transition-all'
          )}
        >
          + {suggestion}
        </button>
      ))}
    </div>
  );
}
