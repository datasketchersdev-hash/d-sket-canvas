/**
 * AIChatPanel
 * Conversational AI chat panel (desktop popover + mobile bottom-sheet).
 * AI-GEN-003: 대화형 AI UI 구현
 *
 * MVVM: 모든 상태/SSE/스토어는 useAIChatPanelVM이 흡수. View는 props/렌더만.
 */

import {
  memo,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import {
  X,
  Sparkles,
  Trash2,
  Loader2,
  AlertTriangle,
  GitBranch,
  PlusCircle,
  Pencil,
  ArrowUpDown,
  MessageCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';
import { useAIChatPanelVM } from '@/hooks/mvvm/useAIChatPanelVM';
import { cn } from '@/lib/utils';
import type { ChatMessage, ExpansionMode } from '@/hooks/mvvm/useChatVM';
import { MessageBubble } from './chat/MessageBubble';
import { ChatInput } from './chat/ChatInput';

export interface AIChatPanelProps {
  canvasId?: string;
}

export const AIChatPanel = memo(function AIChatPanel({ canvasId }: AIChatPanelProps) {
  const vm = useAIChatPanelVM({ canvasId });

  return (
    <Dialog open={vm.isOpen} onOpenChange={(open) => { if (!open && !vm.isLoading) vm.closeChat(); }}>
      <DialogContent
        variant="ai"
        size="sm"
        showCloseButton={false}
        closeOnOutsideClick={!vm.isLoading}
      >
        <DialogTitle className="sr-only">AI 어시스턴트</DialogTitle>
        <PanelContent
          messages={vm.messages}
          isLoading={vm.isLoading}
          inputValue={vm.inputValue}
          selectedNodeCount={vm.selectedNodeCount}
          totalNodeCount={vm.totalNodeCount}
          expansionMode={vm.expansionMode}
          onExpansionModeChange={vm.setExpansionMode}
          onInputChange={vm.setInputValue}
          onKeyDown={vm.handleKeyDown}
          onSubmit={vm.handleSubmit}
          onClose={vm.closeChat}
          onClear={vm.clearMessages}
          messagesEndRef={vm.messagesEndRef}
          inputRef={vm.inputRef}
        />
      </DialogContent>
    </Dialog>
  );
});

// ─── PanelContent (공유 레이아웃) ─────────────────────────────────────────────

interface PanelContentProps {
  messages: ChatMessage[];
  isLoading: boolean;
  inputValue: string;
  selectedNodeCount: number;
  totalNodeCount: number;
  expansionMode: ExpansionMode;
  onExpansionModeChange: (mode: ExpansionMode) => void;
  onInputChange: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
  onClear: () => void;
  messagesEndRef: RefObject<HTMLDivElement>;
  inputRef: RefObject<HTMLTextAreaElement>;
}

const PanelContent = memo(function PanelContent({
  messages,
  isLoading,
  inputValue,
  selectedNodeCount,
  totalNodeCount,
  expansionMode,
  onExpansionModeChange,
  onInputChange,
  onKeyDown,
  onSubmit,
  onClose,
  onClear,
  messagesEndRef,
  inputRef,
}: PanelContentProps) {
  const { t } = useTranslation('canvas');
  const showContextWarning = selectedNodeCount === 0 && totalNodeCount >= 30;
  const contextWarningLevel: 'orange' | 'red' = totalNodeCount >= 100 ? 'red' : 'orange';

  return (
    <>
      {/* 헤더 */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--glass-border)] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600">
            <Sparkles className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
            AI 어시스턴트
          </span>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              aria-label={t('ai.chat.clearChat')}
              onClick={onClear}
              className="rounded-md p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-tertiary)] hover:bg-[var(--color-surface-raised,var(--color-border))] hover:text-[var(--color-text-primary)] transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={t('ai.chat.close')}
            onClick={onClose}
            className="rounded-md p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--color-text-tertiary)] hover:bg-[var(--color-surface-raised,var(--color-border))] hover:text-[var(--color-text-primary)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 선택 노드 컨텍스트 배지 + 확장 모드 셀렉터 (#74) */}
      {selectedNodeCount > 0 && (
        <div className="shrink-0 border-b border-[var(--glass-border)] px-3 py-2 space-y-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
            <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
            {selectedNodeCount}개 노드 선택됨 + 이웃 노드 컨텍스트
          </span>
          <div className="flex gap-1">
            {(
              [
                { mode: 'extend' as ExpansionMode, icon: GitBranch, label: '확장' },
                { mode: 'new' as ExpansionMode, icon: PlusCircle, label: '새 영역' },
                { mode: 'modify' as ExpansionMode, icon: Pencil, label: '수정' },
                { mode: 'sort' as ExpansionMode, icon: ArrowUpDown, label: '정렬' },
                { mode: 'chat' as ExpansionMode, icon: MessageCircle, label: '대화' },
              ]
            ).map(({ mode, icon: Icon, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => onExpansionModeChange(mode)}
                className={cn(
                  'flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                  expansionMode === mode
                    ? 'bg-purple-500 text-white'
                    : 'bg-[var(--color-surface-raised,var(--color-border))] text-[var(--color-text-secondary)] hover:bg-purple-100 dark:hover:bg-purple-900/30'
                )}
              >
                <Icon className="h-3 w-3" />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 메시지 목록 */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center px-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900/30">
              <Sparkles className="h-6 w-6 text-purple-500" />
            </div>
            <p className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t('ai.chat.empty.title')}
            </p>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {t('ai.chat.empty.description')}
            </p>
          </div>
        ) : (
          messages.map((msg) => <MessageBubble key={msg.id} message={msg} />)
        )}

        {/* 로딩 인디케이터 */}
        {isLoading && (
          <div className="flex items-start gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600">
              <Sparkles className="h-3.5 w-3.5 text-white" />
            </div>
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[var(--color-border)] bg-[var(--color-surface-raised,var(--color-surface))] px-3 py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-500" />
              <span className="text-xs text-[var(--color-text-secondary)]">생각 중...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Context size warning */}
      {showContextWarning && (
        <div
          className={cn(
            'shrink-0 flex items-start gap-2 border-t px-3 py-2 text-xs',
            contextWarningLevel === 'red'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-400'
              : 'border-orange-200 bg-amber-50 text-amber-700 dark:border-orange-800 dark:bg-amber-950/30 dark:text-amber-400'
          )}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            캔버스에 <strong>{totalNodeCount}개</strong> 노드가 있어 AI가 일부만 참조합니다.
            노드를 선택하면 더 정확한 응답을 받을 수 있습니다.
          </span>
        </div>
      )}

      <ChatInput
        inputValue={inputValue}
        isLoading={isLoading}
        onInputChange={onInputChange}
        onKeyDown={onKeyDown}
        onSubmit={onSubmit}
        inputRef={inputRef}
      />
    </>
  );
});

export default AIChatPanel;
