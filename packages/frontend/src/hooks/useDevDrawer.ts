/**
 * useDevDrawer — DevDrawer ViewModel (#1277)
 *
 * MVVM 패턴: 드로어 상태, fixture 로드, 실행, 골든 승인, 어색해 보고.
 * NODE_ENV !== 'production'에서만 사용.
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { api } from '@lib/api/client';

// ─── Types ───────────────────────────────────────────────

export type AiLogicMode = 'generate' | 'meeting' | 'assistant';

export interface FixtureEntry {
  id: string;
  name: string;
  diagramType: string;
}

export interface DevDrawerResult {
  graphIR: unknown | null;
  error: string | null;
  elapsed: number | null;
}

export interface UseDevDrawerResult {
  // ── Form state ─────────────────────────────────────────
  isOpen: boolean;
  transcript: string;
  setTranscript: (v: string) => void;
  prompt: string;
  setPrompt: (v: string) => void;
  selectedFixtureId: string;
  setSelectedFixtureId: (v: string) => void;
  aiLogicMode: AiLogicMode;
  setAiLogicMode: (v: AiLogicMode) => void;

  // ── Derived state ──────────────────────────────────────
  fixtures: FixtureEntry[];
  fixturesLoading: boolean;
  canExecute: boolean;
  isExecuting: boolean;
  result: DevDrawerResult;

  // ── Actions ────────────────────────────────────────────
  toggle: () => void;
  open: () => void;
  close: () => void;
  handleExecute: () => Promise<void>;
  handleGoldenApprove: () => void;
  handleReportAwkward: () => Promise<void>;
  loadFixtureTranscript: (fixtureId: string) => Promise<void>;
}

// ─── Fixture manifest from /fixtures/manifest.json ───────

interface ManifestJson {
  fixtures: Array<{
    id: string;
    name: string;
    diagramType: string;
  }>;
}

// ─── Transcript fixture loading ──────────────────────────

interface TranscriptFixture {
  segments: Array<{ text: string }>;
}

// ─── Hook ────────────────────────────────────────────────

export function useDevDrawer(): UseDevDrawerResult {
  // ── Drawer visibility ──────────────────────────────────
  const [isOpen, setIsOpen] = useState(false);

  // ── Form state ─────────────────────────────────────────
  const [transcript, setTranscript] = useState('');
  const [prompt, setPrompt] = useState('');
  const [selectedFixtureId, setSelectedFixtureId] = useState('');
  const [aiLogicMode, setAiLogicMode] = useState<AiLogicMode>('generate');

  // ── Fixture manifest ───────────────────────────────────
  const [fixtures, setFixtures] = useState<FixtureEntry[]>([]);
  const [fixturesLoading, setFixturesLoading] = useState(false);

  // ── Execution state ────────────────────────────────────
  const [isExecuting, setIsExecuting] = useState(false);
  const [result, setResult] = useState<DevDrawerResult>({
    graphIR: null,
    error: null,
    elapsed: null,
  });

  // ── Load fixture manifest on open ──────────────────────
  useEffect(() => {
    if (!isOpen || fixtures.length > 0) return;

    let cancelled = false;
    setFixturesLoading(true);

    fetch('/fixtures/manifest.json')
      .then((r) => r.json())
      .then((data: ManifestJson) => {
        if (cancelled) return;
        setFixtures(
          data.fixtures.map((f) => ({
            id: f.id,
            name: f.name,
            diagramType: f.diagramType,
          })),
        );
      })
      .catch(() => {
        // manifest 로드 실패는 무시 — 드롭다운이 빈 상태로 남음
        if (!cancelled) setFixtures([]);
      })
      .finally(() => {
        if (!cancelled) setFixturesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, fixtures.length]);

  // ── Derived ────────────────────────────────────────────
  const canExecute = useMemo(() => {
    if (isExecuting) return false;
    if (aiLogicMode === 'meeting') return transcript.trim().length > 0;
    return prompt.trim().length > 0;
  }, [isExecuting, aiLogicMode, transcript, prompt]);

  // ── Actions ────────────────────────────────────────────
  const toggle = useCallback(() => setIsOpen((v) => !v), []);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const loadFixtureTranscript = useCallback(async (fixtureId: string) => {
    if (!fixtureId) return;
    try {
      const res = await fetch(`/fixtures/transcripts/${fixtureId}/transcript.json`);
      const data: TranscriptFixture = await res.json();
      const text = data.segments.map((s) => s.text).join('\n');
      setTranscript(text);
      setSelectedFixtureId(fixtureId);
    } catch {
      console.warn(`[DevDrawer] Failed to load fixture transcript: ${fixtureId}`);
    }
  }, []);

  const handleExecute = useCallback(async () => {
    if (!canExecute) return;
    setIsExecuting(true);
    setResult({ graphIR: null, error: null, elapsed: null });

    const startTime = performance.now();
    try {
      // stub: POST /api/v1/internal/dev-execute
      const response = await api.post<{ graphIR: unknown }>('/internal/dev-execute', {
        mode: aiLogicMode,
        transcript: aiLogicMode === 'meeting' ? transcript : undefined,
        prompt,
        fixtureId: selectedFixtureId || undefined,
      });
      const elapsed = Math.round(performance.now() - startTime);
      setResult({ graphIR: response.graphIR, error: null, elapsed });
    } catch (err) {
      const elapsed = Math.round(performance.now() - startTime);
      const message = err instanceof Error ? err.message : String(err);
      setResult({ graphIR: null, error: message, elapsed });
    } finally {
      setIsExecuting(false);
    }
  }, [canExecute, aiLogicMode, transcript, prompt, selectedFixtureId]);

  const handleGoldenApprove = useCallback(async () => {
    if (!result.graphIR) return;
    // 로컬스토리지 + BE에 golden 데이터 저장
    const key = selectedFixtureId
      ? `golden:${selectedFixtureId}`
      : `golden:manual:${Date.now()}`;
    try {
      localStorage.setItem(key, JSON.stringify(result.graphIR));
      console.log(`[DevDrawer] Golden approved → ${key}`);
    } catch {
      console.warn('[DevDrawer] Failed to save golden data');
    }
    // BE에도 good label로 기록
    try {
      await api.post('/internal/bug-capture', {
        fixtureId: selectedFixtureId || null,
        mode: aiLogicMode,
        prompt,
        transcript: aiLogicMode === 'meeting' ? transcript : undefined,
        result: result.graphIR,
        label: 'good',
      });
    } catch {
      // BE 실패해도 localStorage에는 저장됨
    }
  }, [result.graphIR, selectedFixtureId, aiLogicMode, prompt, transcript]);

  const handleReportAwkward = useCallback(async () => {
    const payload = {
      fixtureId: selectedFixtureId || null,
      mode: aiLogicMode,
      prompt,
      transcript: aiLogicMode === 'meeting' ? transcript : undefined,
      result: result.graphIR,
      label: 'awkward' as const,
      timestamp: new Date().toISOString(),
    };

    try {
      await api.post('/internal/bug-capture', payload);
    } catch {
      console.log('[DevDrawer] Bug capture (stub):', JSON.stringify(payload, null, 2));
    }
  }, [selectedFixtureId, aiLogicMode, prompt, transcript, result.graphIR]);

  return {
    isOpen,
    transcript,
    setTranscript,
    prompt,
    setPrompt,
    selectedFixtureId,
    setSelectedFixtureId,
    aiLogicMode,
    setAiLogicMode,
    fixtures,
    fixturesLoading,
    canExecute,
    isExecuting,
    result,
    toggle,
    open,
    close,
    handleExecute,
    handleGoldenApprove,
    handleReportAwkward,
    loadFixtureTranscript,
  };
}
