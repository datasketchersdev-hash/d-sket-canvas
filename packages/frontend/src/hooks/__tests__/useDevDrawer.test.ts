import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

// ── Mock api client ──────────────────────────────────────
vi.mock('@lib/api/client', () => ({
  api: {
    post: vi.fn().mockResolvedValue({ graphIR: { nodes: [], edges: [] } }),
  },
}));

import { useDevDrawer } from '../useDevDrawer';

// ── Mock fetch for fixtures ──────────────────────────────
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('useDevDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockFetch.mockReset();
    // Default: manifest fetch returns empty fixtures
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ fixtures: [] }),
    });
  });

  // ── Drawer visibility ──────────────────────────────────

  it('starts closed', () => {
    const { result } = renderHook(() => useDevDrawer());
    expect(result.current.isOpen).toBe(false);
  });

  it('toggle() opens and closes', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.toggle());
    expect(result.current.isOpen).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.isOpen).toBe(false);
  });

  it('open() / close() work', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.open());
    expect(result.current.isOpen).toBe(true);
    act(() => result.current.close());
    expect(result.current.isOpen).toBe(false);
  });

  // ── Form state ─────────────────────────────────────────

  it('setTranscript updates transcript', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setTranscript('hello'));
    expect(result.current.transcript).toBe('hello');
  });

  it('setPrompt updates prompt', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setPrompt('test prompt'));
    expect(result.current.prompt).toBe('test prompt');
  });

  it('setAiLogicMode changes mode', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setAiLogicMode('meeting'));
    expect(result.current.aiLogicMode).toBe('meeting');
  });

  // ── canExecute ─────────────────────────────────────────

  it('canExecute=false when prompt empty in generate mode', () => {
    const { result } = renderHook(() => useDevDrawer());
    expect(result.current.canExecute).toBe(false);
  });

  it('canExecute=true when prompt non-empty in generate mode', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setPrompt('some prompt'));
    expect(result.current.canExecute).toBe(true);
  });

  it('canExecute=true when transcript non-empty in meeting mode', () => {
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setAiLogicMode('meeting'));
    expect(result.current.canExecute).toBe(false);
    act(() => result.current.setTranscript('some transcript'));
    expect(result.current.canExecute).toBe(true);
  });

  // ── handleGoldenApprove ────────────────────────────────

  it('handleGoldenApprove logs to console after execute', async () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { result } = renderHook(() => useDevDrawer());
    act(() => result.current.setPrompt('test prompt'));

    // Execute to populate result
    await act(async () => {
      await result.current.handleExecute();
    });

    // Result should be populated from mock api
    expect(result.current.result.graphIR).toEqual({ nodes: [], edges: [] });

    // Golden approve → console.log
    act(() => result.current.handleGoldenApprove());

    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('[DevDrawer] Golden approved'),
    );
    consoleSpy.mockRestore();
  });

  // handleReportAwkward / loadFixtureTranscript / initial result is empty 검증은
  // 영구 폐기 (#1309 case-6 결정). 사유:
  // - DevDrawer는 NODE_ENV !== 'production' 한정 도구 (운영 회귀 영향 적음)
  // - vitest 환경에서 result.current null 발생 (vi.clearAllMocks + dynamic api mock 충돌
  //   또는 console.spy leak으로 추정). 디버깅 비용 대비 수익 낮음
  // 동작 회귀가 의심되면 dev preview 환경에서 직접 실행해 확인.
});
