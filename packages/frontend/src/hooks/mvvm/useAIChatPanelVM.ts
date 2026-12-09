/**
 * AIChatPanel ViewModel
 *
 * 대화형 AI 채팅 패널의 모든 상태/액션을 흡수.
 * - 3개 스토어(chat/canvas/ai) 결합
 * - SSE 스트리밍 + chat/generate 모드 분기
 * - 에러 매핑(402/403/429) 사용자 메시지 변환
 *
 * View(AIChatPanel)는 vm.* 인터페이스만 사용.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import { useChatStore, type ChatMessage, type ExpansionMode } from '@/store/chatStore';
import { useCanvasStore } from '@/store/canvasStore';
import { useAIStore } from '@/store/aiStore';
import { aiApi } from '@/lib/api/ai';
import { serializeSelectedContext } from '@/lib/canvas-serializer';
import { loggers } from '@/lib/logger';

const log = loggers.ai;

export interface UseAIChatPanelVMOptions {
  canvasId?: string;
}

export interface UseAIChatPanelVMResult {
  // 스토어 상태
  isOpen: boolean;
  messages: ChatMessage[];
  isLoading: boolean;
  expansionMode: ExpansionMode;
  selectedNodeCount: number;
  totalNodeCount: number;
  // 입력 상태
  inputValue: string;
  setInputValue: (v: string) => void;
  // refs
  messagesEndRef: RefObject<HTMLDivElement>;
  inputRef: RefObject<HTMLTextAreaElement>;
  // 핸들러
  handleSend: () => Promise<void>;
  handleKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  handleSubmit: (e: FormEvent) => void;
  setExpansionMode: (mode: ExpansionMode) => void;
  closeChat: () => void;
  clearMessages: () => void;
}

const ERROR_MAP: Array<[RegExp, string]> = [
  [/402|Payment/, '크레딧이 부족합니다. 크레딧을 충전해주세요.'],
  [/403/, 'AI 채팅은 Pro 플랜 이상에서 사용 가능합니다.'],
  [/429/, '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.'],
];

function mapErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    for (const [pattern, msg] of ERROR_MAP) {
      if (pattern.test(err.message)) return msg;
    }
  }
  return '일시적인 오류가 발생했습니다. 다시 시도해주세요.';
}

const MODE_LABELS: Record<string, string> = {
  extend: '확장',
  new: '새 영역 생성',
  modify: '수정',
  sort: '정렬',
  chat: '대화',
};

export function useAIChatPanelVM({ canvasId }: UseAIChatPanelVMOptions): UseAIChatPanelVMResult {
  const {
    isOpen,
    messages,
    isLoading,
    expansionMode,
    closeChat,
    addMessage,
    setLoading,
    clearMessages,
    setExpansionMode,
  } = useChatStore();

  const selectedNodeIds = useCanvasStore((s) => s.selectedNodeIds);
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);

  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 메시지 목록 자동 스크롤
  useEffect(() => {
    if (isOpen) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  // 패널 열림 시 입력창 포커스
  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(focusTimer);
  }, [isOpen]);

  const handleSend = useCallback(async () => {
    const trimmed = inputValue.trim();
    if (!trimmed || isLoading) return;

    addMessage('user', trimmed);
    setInputValue('');
    setLoading(true);

    try {
      const history = messages
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const selectedContext =
        selectedNodeIds.length > 0
          ? serializeSelectedContext(selectedNodeIds, nodes, edges)
          : undefined;

      const response = await aiApi.chatGenerate({
        message: trimmed,
        history,
        canvasId,
        selectedContext,
        language: 'ko',
        // #97 Bug1: FE 'extend' → BE 'expand' 매핑
        mode: (expansionMode === 'extend' ? 'expand' : expansionMode) as
          | 'expand'
          | 'new'
          | 'modify'
          | 'sort'
          | 'chat',
      });

      // #97 Bug2: chat 모드는 텍스트만
      if (expansionMode === 'chat') {
        let chatText = '';
        await new Promise<void>((resolve, reject) => {
          const es = aiApi.streamProgress(
            response.taskId,
            (data) => {
              if (data.type === 'thinking') chatText += data.content ?? '';
              if (data.type === 'complete') {
                if (data.summary) chatText = data.summary;
                clearTimeout(chatSseTimer);
                es.close();
                resolve();
              }
              if (data.type === 'error') {
                clearTimeout(chatSseTimer);
                es.close();
                reject(new Error('Generation failed'));
              }
            },
            () => {
              clearTimeout(chatSseTimer);
              es.close();
              reject(new Error('SSE connection failed'));
            },
          );
          const chatSseTimer = setTimeout(() => {
            es.close();
            reject(new Error('Timed out'));
          }, 60_000);
        });

        addMessage('assistant', chatText || '응답을 받지 못했습니다.');
      } else {
        // Generate modes: 노드/엣지 생성
        const { handleSSEMessage } = useAIStore.getState();
        let nodeCount = 0;
        let edgeCount = 0;

        // 배치 오프셋 계산
        let placementOffset = { x: 0, y: 0 };
        if (selectedNodeIds.length > 0) {
          const selNodes = nodes.filter((n) => selectedNodeIds.includes(n.id));
          if (selNodes.length > 0) {
            const avgY = selNodes.reduce((sum, n) => sum + n.position.y, 0) / selNodes.length;
            const maxX = Math.max(...selNodes.map((n) => n.position.x + (n.width || 200)));
            placementOffset = { x: maxX + 150, y: avgY };
          }
        } else if (nodes.length > 0) {
          const maxX = Math.max(...nodes.map((n) => n.position.x + (n.width || 200)));
          placementOffset = { x: maxX + 200, y: 0 };
        }

        useAIStore.setState({
          isGenerating: true,
          currentTaskId: response.taskId,
          progress: 0,
          currentStep: '',
          generatedNodes: [],
          generatedEdges: [],
          error: null,
          placementOffset,
        });

        await new Promise<void>((resolve, reject) => {
          const es = aiApi.streamProgress(
            response.taskId,
            (data) => {
              handleSSEMessage(data);
              if (data.type === 'node') nodeCount++;
              if (data.type === 'edge') edgeCount++;
              if (data.type === 'complete') {
                clearTimeout(genSseTimer);
                es.close();
                resolve();
              }
              if (data.type === 'error') {
                clearTimeout(genSseTimer);
                es.close();
                reject(new Error('Generation failed'));
              }
            },
            () => {
              clearTimeout(genSseTimer);
              es.close();
              reject(new Error('SSE connection failed'));
            },
          );
          const genSseTimer = setTimeout(() => {
            es.close();
            reject(new Error('Generation timed out'));
          }, 120_000);
        });

        const modeLabel = MODE_LABELS[expansionMode] ?? expansionMode;
        if (nodeCount > 0) {
          addMessage(
            'assistant',
            `**${modeLabel} 완료** — 캔버스에 ${nodeCount}개 노드와 ${edgeCount}개 엣지가 생성되었습니다.`,
            { generatedNodeCount: nodeCount, generatedEdgeCount: edgeCount },
          );
        } else {
          addMessage('assistant', '생성이 완료되었습니다.');
        }
      }
    } catch (err) {
      log.error('AI chat error:', err);
      addMessage('assistant', mapErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    inputValue,
    isLoading,
    messages,
    addMessage,
    setLoading,
    canvasId,
    selectedNodeIds,
    nodes,
    edges,
    expansionMode,
  ]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void handleSend();
      }
    },
    [handleSend],
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void handleSend();
    },
    [handleSend],
  );

  return {
    isOpen,
    messages,
    isLoading,
    expansionMode,
    selectedNodeCount: selectedNodeIds.length,
    totalNodeCount: nodes.length,
    inputValue,
    setInputValue,
    messagesEndRef,
    inputRef,
    handleSend,
    handleKeyDown,
    handleSubmit,
    setExpansionMode,
    closeChat,
    clearMessages,
  };
}
