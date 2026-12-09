/**
 * AIChatFAB
 * Floating Action Button for opening the AI Chat panel
 * AI-GEN-003: 오른쪽 하단 고정 FAB
 */

import { memo } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@d-sket/design-system';

import { useAIChatFABVM } from '@/hooks/mvvm/useAIChatFABVM';
import { cn } from '@/lib/utils';

/**
 * AIChatFAB - 오른쪽 하단 고정 AI 채팅 플로팅 버튼
 * - 데스크탑: bottom-4 right-4
 * - 모바일: MobileNodeBar(~88px) 위 → bottom-32 (MOBILE-UX-001)
 */
export const AIChatFAB = memo(function AIChatFAB() {
  const { isOpen, selectedCount, toggleChat } = useAIChatFABVM();

  return (
    <Button
      type="button"
      size="icon-lg"
      aria-label={isOpen ? 'AI 채팅 닫기' : 'AI 어시스턴트 열기'}
      onClick={toggleChat}
      className={cn(
        'fixed bottom-32 right-4 z-50 rounded-full shadow-lg md:bottom-4 [&_svg]:size-6',
        isOpen && 'ring-2 ring-[var(--color-button-focus)] ring-offset-2 ring-offset-[var(--color-background)]',
      )}
    >
      <Sparkles aria-hidden="true" />

      {/* 선택된 노드 개수 배지 */}
      {selectedCount > 0 && (
        <span
          aria-label={`${selectedCount}개 노드 선택됨`}
          className={cn(
            'absolute -right-1 -top-1',
            'flex h-5 w-5 items-center justify-center rounded-full',
            'bg-[var(--color-surface)] border border-[var(--color-border)]',
            'text-[10px] font-bold text-[var(--color-text-primary)]',
          )}
        >
          {selectedCount > 9 ? '9+' : selectedCount}
        </span>
      )}
    </Button>
  );
});

export default AIChatFAB;
