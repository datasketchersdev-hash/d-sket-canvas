/**
 * useAIGenerateInline Unit Tests — #1155 MVVM 전환 TDD / #1285 토글 제거
 *
 * 검증 목록:
 * 1. handleGenerate — non-auto: store.startGeneration 직접 호출
 * 2. handleGenerate — auto: recommendDiagramType 호출 후 즉시 startGeneration 호출
 * 3. handleGenerate — auto: recommendedType으로 startGeneration 호출
 * 4. handleGenerate — prompt 10자 미만이면 canGenerate=false → 호출 안 됨
 * 5. handleGenerate — isGenerating=true이면 canGenerate=false → 호출 안 됨
 * 6. handleGenerate — recommend 실패 시 폴백 (startGeneration 'auto' 호출)
 * 7. handleGenerate — 성공 시 recommendation 상태 설정 (reasoning 표시용)
 * 8. handleGenerate — 성공 후 recommendedType으로 startGeneration 호출
 * 9. handleDiagramTypeChange — diagramType 변경 + recommendation 초기화
 * 10. canGenerate updates reactively when prompt changes
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

// ── Mocks (factories use inline vi.fn() — no top-level vars before hoisting) ──

vi.mock('@/store/aiStore', () => ({
  useAIStore: vi.fn(() => ({ startGeneration: vi.fn().mockResolvedValue(undefined) })),
  useIsGenerating: vi.fn(() => false),
  useGenerationError: vi.fn(() => null),
  useIsUpgradeRequired: vi.fn(() => false),
  useDefaultByokProvider: vi.fn(() => null),
  useDefaultByokModel: vi.fn(() => null),
}));

vi.mock('@/store/canvasStore', () => ({
  useCanvasNodes: vi.fn(() => []),
}));

vi.mock('@/store/authStore', () => ({
  useUser: vi.fn(() => ({ plan: 'pro' })),
}));

vi.mock('@/hooks/useAiKeys', () => ({
  useAiKeys: vi.fn(() => ({ keys: [], isByokActive: false })),
}));

vi.mock('@/lib/api/ai', () => ({
  aiApi: {
    recommendDiagramType: vi.fn(),
  },
}));

vi.mock('@xyflow/react', () => ({
  useReactFlow: vi.fn(() => ({ getViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })) })),
}));

vi.mock('@/lib/logger', () => ({
  loggers: { ai: { error: vi.fn(), warn: vi.fn() } },
}));

vi.mock('@/lib/ai/providerModels', () => ({
  getDefaultModel: vi.fn(() => 'gpt-4o'),
  PROVIDER_INFO: {},
}));

// ── Import after mocks ───────────────────────────────────────────────────────

import { useAIGenerateInline } from '../useAIGenerateInline';
import { useAIStore, useIsGenerating } from '@/store/aiStore';
import { aiApi } from '@/lib/api/ai';

// ── Typed mock refs (for per-test configuration) ──────────────────────────────
const mockStartGeneration = vi.fn().mockResolvedValue(undefined);
const mockRecommendDiagramType = aiApi.recommendDiagramType as ReturnType<typeof vi.fn>;

// ── Helpers ──────────────────────────────────────────────────────────────────

const VALID_PROMPT = 'Create a login flow with 5 steps';
const SHORT_PROMPT = 'short';

const defaultProps = {
  canvasId: 'canvas-abc-123',
  language: 'en' as const,
};

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useAIGenerateInline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStartGeneration.mockResolvedValue(undefined);
    mockRecommendDiagramType.mockReset();
    (useAIStore as ReturnType<typeof vi.fn>).mockReturnValue({ startGeneration: mockStartGeneration });
    (useIsGenerating as ReturnType<typeof vi.fn>).mockReturnValue(false);
  });

  it('1. handleGenerate (non-auto) — calls startGeneration with explicit diagram type', async () => {
    const { result } = renderHook(() => useAIGenerateInline(defaultProps));

    act(() => { result.current.setPrompt(VALID_PROMPT); });
    act(() => { result.current.setDiagramType('flowchart'); });

    await act(async () => { await result.current.handleGenerate(); });

    expect(mockStartGeneration).toHaveBeenCalledOnce();
    const [, opts] = mockStartGeneration.mock.calls[0];
    expect(opts.diagramType).toBe('flowchart');
    expect(opts.canvasId).toBe('canvas-abc-123');
  });

  it('2. handleGenerate (auto) — calls recommendDiagramType then immediately startGeneration', async () => {
    mockRecommendDiagramType.mockResolvedValue({
      recommendedType: 'mindmap',
      confidence: 'high',
      reasoning: 'Hierarchical content',
    });

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));

    act(() => { result.current.setPrompt(VALID_PROMPT); });
    // diagramType='auto' is the default — always recommends

    await act(async () => { await result.current.handleGenerate(); });

    // Should call recommendDiagramType AND startGeneration immediately
    expect(mockRecommendDiagramType).toHaveBeenCalledWith(VALID_PROMPT);
    expect(mockStartGeneration).toHaveBeenCalledOnce();
    const [, opts] = mockStartGeneration.mock.calls[0];
    expect(opts.diagramType).toBe('mindmap');
  });

  it('3. handleGenerate (auto) — startGeneration called with recommendedType', async () => {
    mockRecommendDiagramType.mockResolvedValue({
      recommendedType: 'sequence',
      confidence: 'high',
      reasoning: 'Step by step flow',
    });

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));

    act(() => { result.current.setPrompt(VALID_PROMPT); });

    await act(async () => { await result.current.handleGenerate(); });

    const [, opts] = mockStartGeneration.mock.calls[0];
    expect(opts.diagramType).toBe('sequence');
  });

  it('4. handleGenerate — prompt < 10 chars → canGenerate=false, no startGeneration call', async () => {
    const { result } = renderHook(() => useAIGenerateInline(defaultProps));

    act(() => { result.current.setPrompt(SHORT_PROMPT); });

    expect(result.current.canGenerate).toBe(false);

    await act(async () => { await result.current.handleGenerate(); });

    expect(mockStartGeneration).not.toHaveBeenCalled();
  });

  it('5. handleGenerate — isGenerating=true → canGenerate=false, no call', async () => {
    (useIsGenerating as ReturnType<typeof vi.fn>).mockReturnValue(true);

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));
    act(() => { result.current.setPrompt(VALID_PROMPT); });

    expect(result.current.canGenerate).toBe(false);

    await act(async () => { await result.current.handleGenerate(); });

    expect(mockStartGeneration).not.toHaveBeenCalled();
  });

  it('6. handleGenerate (auto) — recommendDiagramType fails → fallback to startGeneration("auto")', async () => {
    mockRecommendDiagramType.mockRejectedValue(new Error('network error'));

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));
    act(() => { result.current.setPrompt(VALID_PROMPT); });

    await act(async () => { await result.current.handleGenerate(); });

    expect(mockStartGeneration).toHaveBeenCalledOnce();
    const [, opts] = mockStartGeneration.mock.calls[0];
    expect(opts.diagramType).toBe('auto');
  });

  it('7. handleGenerate (auto) — recommendation state is set for reasoning display', async () => {
    mockRecommendDiagramType.mockResolvedValue({
      recommendedType: 'erd',
      confidence: 'medium',
      reasoning: 'Database entities detected',
    });

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));
    act(() => { result.current.setPrompt(VALID_PROMPT); });

    await act(async () => { await result.current.handleGenerate(); });

    expect(result.current.recommendation).not.toBeNull();
    expect(result.current.recommendation?.recommendedType).toBe('erd');
    expect(result.current.recommendation?.reasoning).toBe('Database entities detected');
  });

  it('8. handleGenerate (auto) — startGeneration called with recommendedType, not "auto"', async () => {
    mockRecommendDiagramType.mockResolvedValue({
      recommendedType: 'sequence',
      confidence: 'high',
      reasoning: 'Step by step flow',
    });

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));
    act(() => { result.current.setPrompt(VALID_PROMPT); });

    await act(async () => { await result.current.handleGenerate(); });

    const [, opts] = mockStartGeneration.mock.calls[0];
    expect(opts.diagramType).toBe('sequence');
  });

  it('9. handleDiagramTypeChange — updates diagramType and clears recommendation', async () => {
    mockRecommendDiagramType.mockResolvedValue({
      recommendedType: 'mindmap',
      confidence: 'high',
      reasoning: 'test',
    });

    const { result } = renderHook(() => useAIGenerateInline(defaultProps));
    act(() => { result.current.setPrompt(VALID_PROMPT); });
    await act(async () => { await result.current.handleGenerate(); });
    expect(result.current.recommendation).not.toBeNull();

    act(() => { result.current.handleDiagramTypeChange('flowchart'); });

    expect(result.current.diagramType).toBe('flowchart');
    expect(result.current.recommendation).toBeNull();
  });

  it('10. canGenerate updates reactively when prompt changes', () => {
    const { result } = renderHook(() => useAIGenerateInline(defaultProps));

    act(() => { result.current.setPrompt(SHORT_PROMPT); });
    expect(result.current.canGenerate).toBe(false);

    act(() => { result.current.setPrompt(VALID_PROMPT); });
    expect(result.current.canGenerate).toBe(true);
  });
});
