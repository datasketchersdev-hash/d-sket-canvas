/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * MessageBubble — AI 채팅 메시지 버블
 * AIChatPanel에서 추출 (#1037)
 */

import { memo } from 'react';
import { Sparkles, GitBranch } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/hooks/mvvm/useChatVM';

// ── 인라인 마크다운 렌더러 ───────────────────────────────────────────────────

function renderInline(text: string): React.ReactNode {
  // Split by **bold** and `code`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="rounded bg-black/10 px-1 py-0.5 text-xs dark:bg-white/10">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

/** Simple inline markdown: **bold**, `code`, - list items */
export function renderSimpleMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const listMatch = line.match(/^[-*]\s+(.+)/);
    if (listMatch) {
      return (
        <div key={i} className="flex gap-1.5 ml-1">
          <span className="shrink-0">&#8226;</span>
          <span>{renderInline(listMatch[1] ?? '')}</span>
        </div>
      );
    }
    return <div key={i}>{renderInline(line) || '\u00A0'}</div>;
  });
}

// ── MessageBubble ────────────────────────────────────────────────────────────

interface MessageBubbleProps {
  message: ChatMessage;
}

export const MessageBubble = memo(function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user';

  return (
    <div
      className={cn(
        'flex w-full',
        isUser ? 'justify-end' : 'justify-start',
      )}
    >
      {!isUser && (
        <div className="mr-2 mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600">
          <Sparkles className="h-3.5 w-3.5 text-white" />
        </div>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed',
          isUser
            ? 'rounded-br-sm bg-gradient-to-br from-violet-500 to-indigo-600 text-white'
            : 'rounded-bl-sm bg-[var(--color-surface-raised,var(--color-surface))] border border-[var(--color-border)] text-[var(--color-text-primary)]',
        )}
      >
        {/* #74: Simple markdown rendering for assistant, plain text for user */}
        <div className="whitespace-pre-wrap break-words">
          {isUser ? message.content : renderSimpleMarkdown(message.content)}
        </div>
        {/* Generation result badge */}
        {message.generatedNodeCount && message.generatedNodeCount > 0 && (
          <div className="mt-1.5 flex items-center gap-1 text-xs opacity-70">
            <GitBranch className="h-3 w-3" />
            <span>{message.generatedNodeCount}개 노드 생성됨</span>
          </div>
        )}
      </div>
    </div>
  );
});
