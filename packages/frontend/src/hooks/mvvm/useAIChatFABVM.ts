/**
 * AIChatFAB ViewModel
 *
 * AI 채팅 FAB(Floating Action Button)의 상태/핸들러.
 */
import { useChatStore } from '@/store/chatStore';
import { useCanvasStore } from '@/store/canvasStore';

export interface UseAIChatFABVMResult {
  isOpen: boolean;
  selectedCount: number;
  toggleChat: () => void;
}

export function useAIChatFABVM(): UseAIChatFABVMResult {
  const { isOpen, toggleChat } = useChatStore();
  const selectedNodeIds = useCanvasStore((s) => s.selectedNodeIds);
  return {
    isOpen,
    selectedCount: selectedNodeIds.length,
    toggleChat,
  };
}
