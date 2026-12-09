import { useChatStore, type ChatMessage, type ExpansionMode } from '@/store/chatStore';

/**
 * useChatVM — chatStore wrapper (Plan-10 Phase 3 / GitLab #1308 Phase-4).
 *
 * 컴포넌트(View)는 store를 직접 import하지 않고 본 훅으로 chat 패널 상태/액션에 접근.
 */
export function useChatVM() {
  const isOpen = useChatStore((s) => s.isOpen);
  const messages = useChatStore((s) => s.messages);
  const isLoading = useChatStore((s) => s.isLoading);
  const expansionMode = useChatStore((s) => s.expansionMode);

  const openChat = useChatStore((s) => s.openChat);
  const closeChat = useChatStore((s) => s.closeChat);
  const toggleChat = useChatStore((s) => s.toggleChat);
  const addMessage = useChatStore((s) => s.addMessage);
  const setLoading = useChatStore((s) => s.setLoading);
  const clearMessages = useChatStore((s) => s.clearMessages);
  const setExpansionMode = useChatStore((s) => s.setExpansionMode);

  return {
    isOpen,
    messages,
    isLoading,
    expansionMode,
    openChat,
    closeChat,
    toggleChat,
    addMessage,
    setLoading,
    clearMessages,
    setExpansionMode,
  };
}

export type { ChatMessage, ExpansionMode };
