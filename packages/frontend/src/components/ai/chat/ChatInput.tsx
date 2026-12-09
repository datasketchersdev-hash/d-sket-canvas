/**
 * ChatInput — AI 채팅 입력 폼
 * AIChatPanel PanelContent에서 추출 (#1037)
 */

import { memo, type KeyboardEvent, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface ChatInputProps {
  inputValue: string;
  isLoading: boolean;
  onInputChange: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (e: FormEvent) => void;
  inputRef: React.RefObject<HTMLTextAreaElement>;
}

export const ChatInput = memo(function ChatInput({
  inputValue,
  isLoading,
  onInputChange,
  onKeyDown,
  onSubmit,
  inputRef,
}: ChatInputProps) {
  const { t } = useTranslation('canvas');

  return (
    <form
      onSubmit={onSubmit}
      className="shrink-0 border-t border-[var(--glass-border)] p-2"
    >
      <div className="flex items-end gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 focus-within:border-[var(--color-border-strong)]">
        <textarea
          ref={inputRef}
          rows={1}
          value={inputValue}
          onChange={(e) => {
            onInputChange(e.target.value);
            // 자동 높이 조정 (최대 5줄)
            e.target.style.height = 'auto';
            const maxHeight = 5 * 20; // approx 5 lines
            e.target.style.height = `${Math.min(e.target.scrollHeight, maxHeight)}px`;
          }}
          onKeyDown={onKeyDown}
          placeholder="메시지 입력... (Enter: 전송, Shift+Enter: 줄바꿈)"
          disabled={isLoading}
          className={cn(
            'flex-1 resize-none bg-transparent text-sm text-[var(--color-text-primary)]',
            'placeholder:text-[var(--color-text-tertiary)]',
            'focus:outline-none',
            'min-h-[20px] max-h-[100px]',
            isLoading && 'opacity-50',
          )}
        />
        <Button
          type="submit"
          size="icon"
          aria-label={t('canvas:aiChat.send', '전송')}
          disabled={!inputValue.trim() || isLoading}
          className="mb-0.5 size-11 shrink-0"
        >
          <Send />
        </Button>
      </div>
    </form>
  );
});
