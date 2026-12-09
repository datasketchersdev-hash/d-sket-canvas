import {
  useAIStore,
  useCreditBalance,
  useCreditBalanceData,
  useCreditTier,
  useIsLowBalance,
  useTemplates,
  useIsGenerating,
  useGenerationStep,
  useGeneratedNodes,
  useGeneratedEdges,
  useGenerationError,
} from '@/store/aiStore';

/**
 * useAIResourceVM — aiStore wrapper for credit/template/generation 상태 노출
 * (Plan-10 Phase 3 / GitLab #1308 Phase-4).
 *
 * 컴포넌트별 ViewModel(useAIChatPanelVM 등)이 이미 있는 영역과 분리해
 * CreditDisplay/GenerationProgress/TemplateGallery가 직접 store에 접근하던 부분을 wrap.
 */
export function useAIResourceVM() {
  const creditBalance = useCreditBalance();
  const creditBalanceData = useCreditBalanceData();
  const creditTier = useCreditTier();
  const isLowBalance = useIsLowBalance();
  const isLoadingBalance = useAIStore((s) => s.isLoadingBalance);

  const templates = useTemplates();
  const isLoadingTemplates = useAIStore((s) => s.isLoadingTemplates);

  const isGenerating = useIsGenerating();
  const generationStep = useGenerationStep();
  const generatedNodes = useGeneratedNodes();
  const generatedEdges = useGeneratedEdges();
  const generationError = useGenerationError();

  const fetchBalance = useAIStore((s) => s.fetchBalance);
  const fetchTemplates = useAIStore((s) => s.fetchTemplates);
  const cancelGeneration = useAIStore((s) => s.cancelGeneration);
  const clearGeneration = useAIStore((s) => s.clearGeneration);
  const startGeneration = useAIStore((s) => s.startGeneration);

  return {
    creditBalance,
    creditBalanceData,
    creditTier,
    isLowBalance,
    isLoadingBalance,
    templates,
    isLoadingTemplates,
    isGenerating,
    generationStep,
    generatedNodes,
    generatedEdges,
    generationError,
    fetchBalance,
    fetchTemplates,
    cancelGeneration,
    clearGeneration,
    startGeneration,
  };
}
