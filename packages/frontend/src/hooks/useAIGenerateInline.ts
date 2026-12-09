/**
 * useAIGenerateInline — #1155 MVVM ViewModel
 *
 * AIGenerateInline 컴포넌트의 모든 비즈니스 로직을 캡슐화.
 * View(AIGenerateInline.tsx)는 이 훅에서 반환된 props만 받아 렌더링.
 *
 * 책임:
 * - prompt / diagramType / autoMode / recommendation 상태 관리
 * - executeGeneration: placementOffset 계산 + store.startGeneration 호출
 * - handleGenerate: 1-pass/2-pass 분기 (2-pass는 추천 후 즉시 생성, confirm 단계 없음)
 * - canGenerate 파생 상태 계산
 */

import { useState, useCallback, useMemo } from 'react';
import { useReactFlow } from '@xyflow/react';

import {
  useAIStore,
  useIsGenerating,
  useGenerationError,
  useIsUpgradeRequired,
  useDefaultByokProvider,
  useDefaultByokModel,
} from '@/store/aiStore';
import { useUser } from '@/store/authStore';
import { useCanvasNodes } from '@/store/canvasStore';
import { useAiKeys } from '@/hooks/useAiKeys';
import { aiApi } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';
import { getDefaultModel } from '@/lib/ai/providerModels';
import type { AIProvider } from '@/lib/api/aiKeys';
import type { DiagramType, Language, RecommendTypeResponse } from '@/types/ai';

export interface UseAIGenerateInlineOptions {
  canvasId: string;
  language?: Language;
}

export interface UseAIGenerateInlineResult {
  // ── Form state ──────────────────────────────────────────────────────────────
  prompt: string;
  setPrompt: (v: string) => void;
  diagramType: DiagramType;
  setDiagramType: (v: DiagramType) => void;
  selectedProvider: AIProvider | 'default';
  setSelectedProvider: (v: AIProvider | 'default') => void;
  selectedModel: string | null;
  setSelectedModel: (v: string | null) => void;

  // ── recommendation 유지 — reasoning 표시용 ────────────────────────────────
  recommendation: RecommendTypeResponse | null;
  isRecommending: boolean;
  recommendError: string | null;

  // ── Store state (read-only) ──────────────────────────────────────────────────
  isGenerating: boolean;
  generationError: string | null;
  isUpgradeRequired: boolean;
  isByokActive: boolean;

  // ── Derived ─────────────────────────────────────────────────────────────────
  isAutoMode: boolean;
  canGenerate: boolean;
  nodeCount: number;
  showContextWarning: boolean;
  contextWarningLevel: 'none' | 'orange' | 'red';
  maxPromptLength: number;
  generateButtonLabel: string;

  // ── Actions ──────────────────────────────────────────────────────────────────
  handleGenerate: () => Promise<void>;
  handleDiagramTypeChange: (type: DiagramType) => void;
}

export function useAIGenerateInline({
  canvasId,
  language = 'en',
}: UseAIGenerateInlineOptions): UseAIGenerateInlineResult {
  const { getViewport } = useReactFlow();

  // ── Form state ───────────────────────────────────────────────────────────────
  const [prompt, setPrompt] = useState('');
  const [diagramType, setDiagramType] = useState<DiagramType>('auto');
  const [recommendation, setRecommendation] = useState<RecommendTypeResponse | null>(null);
  const [isRecommending, setIsRecommending] = useState(false);
  const [recommendError, setRecommendError] = useState<string | null>(null);

  // ── Store ────────────────────────────────────────────────────────────────────
  const defaultByokProvider = useDefaultByokProvider();
  const defaultByokModel = useDefaultByokModel();
  const [selectedProvider, setSelectedProvider] = useState<AIProvider | 'default'>(
    (defaultByokProvider as AIProvider) ?? 'default'
  );
  const [selectedModel, setSelectedModel] = useState<string | null>(
    defaultByokModel ?? null
  );

  const isGenerating = useIsGenerating();
  const generationError = useGenerationError();
  const isUpgradeRequired = useIsUpgradeRequired();
  const { startGeneration } = useAIStore();
  const user = useUser();
  const { isByokActive } = useAiKeys();

  const nodes = useCanvasNodes();
  const nodeCount = nodes.length;

  // ── Derived ──────────────────────────────────────────────────────────────────
  const maxPromptLength = user?.plan === 'free' || !user?.plan ? 2000 : 10000;
  const isPromptValid = prompt.length >= 10 && prompt.length <= maxPromptLength;
  const isAutoMode = diagramType === 'auto';
  const canGenerate = isPromptValid && !isGenerating && !isUpgradeRequired && !isRecommending;
  const contextWarningLevel: 'none' | 'orange' | 'red' =
    nodeCount >= 100 ? 'red' : nodeCount >= 50 ? 'orange' : 'none';
  const showContextWarning = nodeCount >= 30;

  const generateButtonLabel = useMemo(() => {
    if (isGenerating) return language === 'ko' ? '생성 중...' : 'Generating...';
    if (isRecommending) return language === 'ko' ? 'AI 분석 중...' : 'Analyzing...';
    return language === 'ko' ? '생성하기' : 'Generate';
  }, [isGenerating, isRecommending, language]);

  // ── Core: compute placement offset + call startGeneration ────────────────────
  const executeGeneration = useCallback(async (typeToUse: DiagramType) => {
    try {
      const GAP = 80;
      let placementOffset: { x: number; y: number };

      if (nodes.length > 0) {
        const maxX = Math.max(...nodes.map((n) => n.position.x + (n.width ?? 200)));
        const minX = Math.min(...nodes.map((n) => n.position.x));
        const maxY = Math.max(...nodes.map((n) => n.position.y + (n.height ?? 100)));
        const centerX = (minX + maxX) / 2;
        placementOffset = { x: centerX - 200, y: maxY + GAP };
      } else {
        const viewport = getViewport();
        const centerX = (-viewport.x + window.innerWidth / 2) / viewport.zoom;
        const centerY = (-viewport.y + window.innerHeight / 2) / viewport.zoom;
        placementOffset = { x: centerX - 200, y: centerY - 100 };
      }

      await startGeneration(prompt, {
        diagramType: typeToUse,
        canvasId,
        language,
        maxNodes: 20,
        provider: selectedProvider !== 'default' ? selectedProvider : undefined,
        model:
          selectedProvider !== 'default'
            ? (selectedModel ?? getDefaultModel(selectedProvider))
            : undefined,
        placementOffset,
      });
    } catch (error) {
      loggers.ai.error('Generation failed:', error);
    }
  }, [startGeneration, getViewport, prompt, canvasId, language, selectedProvider, selectedModel, nodes]);

  // ── handleGenerate: auto(항상 추천 후 즉시 생성) / non-auto ─────────────────
  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;

    if (!isAutoMode) {
      await executeGeneration(diagramType);
      return;
    }

    // Auto mode: always recommend type first, then generate immediately
    setRecommendError(null);
    setIsRecommending(true);
    try {
      const result = await aiApi.recommendDiagramType(prompt);
      setRecommendation(result);
      await executeGeneration(result.recommendedType);
    } catch (err) {
      loggers.ai.warn('[AI-GEN-001] recommendDiagramType 실패 — 폴백:', err);
      setRecommendError(
        language === 'ko'
          ? '추천 요청에 실패했습니다. 자동 모드로 생성합니다.'
          : 'Recommendation failed. Generating with auto mode.'
      );
      await executeGeneration('auto');
    } finally {
      setIsRecommending(false);
    }
  }, [canGenerate, isAutoMode, diagramType, executeGeneration, prompt, language]);

  // ── handleDiagramTypeChange ───────────────────────────────────────────────────
  const handleDiagramTypeChange = useCallback((type: DiagramType) => {
    setDiagramType(type);
    setRecommendation(null);
    setRecommendError(null);
  }, []);

  return {
    // Form state
    prompt,
    setPrompt,
    diagramType,
    setDiagramType,
    selectedProvider,
    setSelectedProvider,
    selectedModel,
    setSelectedModel,
    // recommendation 유지 (reasoning 표시용)
    recommendation,
    isRecommending,
    recommendError,
    // Store state
    isGenerating,
    generationError,
    isUpgradeRequired,
    isByokActive,
    // Derived
    isAutoMode,
    canGenerate,
    nodeCount,
    showContextWarning,
    contextWarningLevel,
    maxPromptLength,
    generateButtonLabel,
    // Actions
    handleGenerate,
    handleDiagramTypeChange,
  };
}
