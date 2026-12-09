/**
 * aiStore unit tests
 * Covers pure synchronous state actions:
 * - setProgress, addGeneratedNode, addGeneratedEdge, setError
 * - clearGeneration, handleSSEMessage (all event types)
 * - setDefaultByok (state + localStorage)
 * - setEstimatedCredits, clearHistory
 */

import { act } from 'react';
import { vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────

vi.mock('@/lib/api/ai', () => ({
  aiApi: {
    generate: vi.fn(),
    getTemplates: vi.fn(),
    getHistory: vi.fn(),
    recommendType: vi.fn(),
    cancelGeneration: vi.fn(),
  },
  creditApi: {
    getBalance: vi.fn(),
  },
  defaultTemplates: [
    { id: 'tpl-1', name: 'Blank', category: 'other' },
  ],
}));

vi.mock('@/lib/api/client', () => ({
  ApiError: class extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));

vi.mock('@/lib/api/transformers', () => ({
  smartTransformNode: vi.fn((n) => n),
  smartTransformEdge: vi.fn((e) => e),
}));

vi.mock('@/lib/logger', () => ({
  loggers: {
    ai: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));

vi.mock('@/lib/analytics', () => ({
  trackAIGenerate: vi.fn(),
}));

vi.mock('@/lib/ai/diagramLayout', () => ({
  getTempStreamingPosition: vi.fn(() => ({ x: 0, y: 0 })),
}));

// ── Import after mocks ─────────────────────────────────────────────

import { useAIStore } from '../aiStore';
import type { SSEEventData } from '@/types/ai';
import type { CanvasNode, CanvasEdge } from '@/types/canvas';

// ──────────────────────────────────────────────────────────────────

function resetStore() {
  act(() => { useAIStore.getState().reset(); });
}

const makeNode = (id: string): CanvasNode => ({
  id,
  type: 'text',
  position: { x: 0, y: 0 },
  data: { type: 'text', text: 'hi' },
});

const makeEdge = (id: string): CanvasEdge => ({
  id,
  source: 'a',
  target: 'b',
  type: 'default',
});

// ──────────────────────────────────────────────────────────────────

describe('aiStore', () => {
  beforeEach(() => {
    resetStore();
    vi.clearAllMocks();
  });

  // ── Initial state ──────────────────────────────────────────────
  describe('initial state', () => {
    it('starts with isGenerating=false', () => {
      expect(useAIStore.getState().isGenerating).toBe(false);
    });

    it('starts with empty generatedNodes and generatedEdges', () => {
      expect(useAIStore.getState().generatedNodes).toHaveLength(0);
      expect(useAIStore.getState().generatedEdges).toHaveLength(0);
    });

    it('starts with null error', () => {
      expect(useAIStore.getState().error).toBeNull();
    });

    it('starts with progress=0', () => {
      expect(useAIStore.getState().progress).toBe(0);
    });
  });

  // ── setProgress ────────────────────────────────────────────────
  describe('setProgress', () => {
    it('sets progress value', () => {
      act(() => { useAIStore.getState().setProgress(50); });
      expect(useAIStore.getState().progress).toBe(50);
    });

    it('sets progress with step', () => {
      act(() => { useAIStore.getState().setProgress(75, 'Generating nodes...'); });
      expect(useAIStore.getState().progress).toBe(75);
      expect(useAIStore.getState().currentStep).toBe('Generating nodes...');
    });

    it('keeps previous step when none provided', () => {
      act(() => { useAIStore.getState().setProgress(30, 'Step A'); });
      act(() => { useAIStore.getState().setProgress(60); });
      expect(useAIStore.getState().currentStep).toBe('Step A');
    });
  });

  // ── addGeneratedNode ──────────────────────────────────────────
  describe('addGeneratedNode', () => {
    it('appends a node to generatedNodes', () => {
      act(() => { useAIStore.getState().addGeneratedNode(makeNode('n1')); });
      expect(useAIStore.getState().generatedNodes).toHaveLength(1);
      expect(useAIStore.getState().generatedNodes[0].id).toBe('n1');
    });

    it('accumulates multiple nodes', () => {
      act(() => {
        useAIStore.getState().addGeneratedNode(makeNode('n1'));
        useAIStore.getState().addGeneratedNode(makeNode('n2'));
        useAIStore.getState().addGeneratedNode(makeNode('n3'));
      });
      expect(useAIStore.getState().generatedNodes).toHaveLength(3);
    });
  });

  // ── addGeneratedEdge ──────────────────────────────────────────
  describe('addGeneratedEdge', () => {
    it('appends an edge to generatedEdges', () => {
      act(() => { useAIStore.getState().addGeneratedEdge(makeEdge('e1')); });
      expect(useAIStore.getState().generatedEdges).toHaveLength(1);
    });

    it('accumulates multiple edges', () => {
      act(() => {
        useAIStore.getState().addGeneratedEdge(makeEdge('e1'));
        useAIStore.getState().addGeneratedEdge(makeEdge('e2'));
      });
      expect(useAIStore.getState().generatedEdges).toHaveLength(2);
    });
  });

  // ── setError ──────────────────────────────────────────────────
  describe('setError', () => {
    it('sets an error string', () => {
      act(() => { useAIStore.getState().setError('Something went wrong'); });
      expect(useAIStore.getState().error).toBe('Something went wrong');
    });

    it('clears error with null', () => {
      act(() => { useAIStore.getState().setError('oops'); });
      act(() => { useAIStore.getState().setError(null); });
      expect(useAIStore.getState().error).toBeNull();
    });
  });

  // ── clearGeneration ───────────────────────────────────────────
  describe('clearGeneration', () => {
    it('resets all generation state', () => {
      act(() => {
        useAIStore.getState().addGeneratedNode(makeNode('n1'));
        useAIStore.getState().setProgress(80, 'Almost done');
        useAIStore.getState().setError('err');
      });

      act(() => { useAIStore.getState().clearGeneration(); });

      const s = useAIStore.getState();
      expect(s.isGenerating).toBe(false);
      expect(s.progress).toBe(0);
      expect(s.currentStep).toBe('');
      expect(s.generatedNodes).toHaveLength(0);
      expect(s.generatedEdges).toHaveLength(0);
      expect(s.error).toBeNull();
      expect(s.currentTaskId).toBeNull();
    });
  });

  // ── handleSSEMessage ──────────────────────────────────────────
  describe('handleSSEMessage', () => {
    it('progress event updates progress and step', () => {
      const msg: SSEEventData = { type: 'progress', progress: 42, step: 'Building graph' };
      act(() => { useAIStore.getState().handleSSEMessage(msg); });
      expect(useAIStore.getState().progress).toBe(42);
      expect(useAIStore.getState().currentStep).toBe('Building graph');
    });

    it('progress event clamps to 0-100', () => {
      act(() => { useAIStore.getState().handleSSEMessage({ type: 'progress', progress: 150 }); });
      expect(useAIStore.getState().progress).toBe(100);

      act(() => { useAIStore.getState().handleSSEMessage({ type: 'progress', progress: -10 }); });
      expect(useAIStore.getState().progress).toBe(0);
    });

    it('node event appends a transformed node', () => {
      const node = makeNode('n1');
      act(() => {
        useAIStore.getState().handleSSEMessage({ type: 'node', node });
      });
      expect(useAIStore.getState().generatedNodes).toHaveLength(1);
    });

    it('edge event appends a transformed edge', () => {
      const edge = makeEdge('e1');
      act(() => {
        useAIStore.getState().handleSSEMessage({ type: 'edge', edge });
      });
      expect(useAIStore.getState().generatedEdges).toHaveLength(1);
    });

    it('error event sets isGenerating=false and stores error message', () => {
      act(() => {
        useAIStore.getState().handleSSEMessage({
          type: 'error',
          error: 'Backend failed',
        });
      });
      const s = useAIStore.getState();
      expect(s.isGenerating).toBe(false);
      expect(s.error).toBe('Backend failed');
      expect(s.currentTaskId).toBeNull();
    });

    it('error event falls back to "Generation failed" when no message', () => {
      act(() => {
        useAIStore.getState().handleSSEMessage({ type: 'error' });
      });
      expect(useAIStore.getState().error).toBe('Generation failed');
    });

    it('complete event sets isGenerating=false and progress=100', () => {
      act(() => {
        useAIStore.getState().handleSSEMessage({
          type: 'complete',
          result: { nodes: [], edges: [] },
        });
      });
      const s = useAIStore.getState();
      expect(s.isGenerating).toBe(false);
      expect(s.progress).toBe(100);
      expect(s.currentStep).toBe('Complete');
    });

    it('complete event stores result nodes and edges', () => {
      const node = makeNode('result-node');
      const edge = makeEdge('result-edge');
      act(() => {
        useAIStore.getState().handleSSEMessage({
          type: 'complete',
          result: { nodes: [node], edges: [edge] },
        });
      });
      expect(useAIStore.getState().generatedNodes).toHaveLength(1);
      expect(useAIStore.getState().generatedEdges).toHaveLength(1);
    });
  });

  // ── setEstimatedCredits ───────────────────────────────────────
  describe('setEstimatedCredits', () => {
    it('stores estimated credit count', () => {
      act(() => { useAIStore.getState().setEstimatedCredits(5); });
      expect(useAIStore.getState().estimatedCredits).toBe(5);
    });
  });

  // ── clearHistory ──────────────────────────────────────────────
  describe('clearHistory', () => {
    it('empties history array', () => {
      act(() => { useAIStore.getState().clearHistory(); });
      expect(useAIStore.getState().history).toHaveLength(0);
    });
  });

  // ── setDefaultByok ────────────────────────────────────────────
  describe('setDefaultByok', () => {
    it('sets provider and model in state', () => {
      act(() => { useAIStore.getState().setDefaultByok('openai', 'gpt-4o'); });
      expect(useAIStore.getState().defaultByokProvider).toBe('openai');
      expect(useAIStore.getState().defaultByokModel).toBe('gpt-4o');
    });

    it('persists to localStorage', () => {
      act(() => { useAIStore.getState().setDefaultByok('anthropic', 'claude-3-5-sonnet'); });
      expect(localStorage.getItem('byok-default-provider')).toBe('anthropic');
      expect(localStorage.getItem('byok-default-model')).toBe('claude-3-5-sonnet');
    });

    it('clears provider and model when set to null', () => {
      act(() => { useAIStore.getState().setDefaultByok('openai', 'gpt-4o'); });
      act(() => { useAIStore.getState().setDefaultByok(null, null); });
      expect(useAIStore.getState().defaultByokProvider).toBeNull();
      expect(useAIStore.getState().defaultByokModel).toBeNull();
      expect(localStorage.getItem('byok-default-provider')).toBeNull();
    });
  });
});
