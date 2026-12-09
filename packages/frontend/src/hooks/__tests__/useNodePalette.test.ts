/**
 * useNodePalette Unit Tests — #1155-2 MVVM TDD
 *
 * 검증 목록:
 * 1. detectDiagramMode — 빈 캔버스 → 'free'
 * 2. detectDiagramMode — erd-entity 있으면 → 'erd'
 * 3. detectDiagramMode — flowchart-start 있으면 → 'flowchart'
 * 4. detectDiagramMode — mindmap-root 있으면 → 'mindmap'
 * 5. detectDiagramMode — sequence-participant 있으면 → 'sequence'
 * 6. detectDiagramMode — org-profile 있으면 → 'orgchart'
 * 7. detectDiagramMode — timeline-event 있으면 → 'timeline'
 * 8. useNodePalette — 초기 mode 'free'
 * 9. useNodePalette — handleModeSelect → mode 변경
 * 10. useNodePalette — canvasId 변경 시 auto-detect 리셋 후 재감지
 * 11. useNodePalette — nodes에 erd-entity 있으면 auto-detect mode='erd'
 * 12. useNodePalette — handleModeSelect 후 nodes 변경해도 mode 고정 (사용자 override)
 * 13. useNodePalette — activeNodeConfigs는 현재 mode의 nodeTypes 기반
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockNodes: { id: string; type: string }[] = [];
const mockCanvasId = 'canvas-001';

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: vi.fn((selector: (s: { nodes: typeof mockNodes; canvasId: string }) => unknown) =>
    selector({ nodes: mockNodes, canvasId: mockCanvasId })
  ),
}));

vi.mock('@/data/nodeTypes', () => ({
  NODE_TYPE_META: [
    { type: 'text',                  icon: () => null, paletteKey: 'text',        shortcut: 't' },
    { type: 'sticky',                icon: () => null, paletteKey: 'sticky',      shortcut: undefined },
    { type: 'file',                  icon: () => null, paletteKey: 'file',        shortcut: undefined },
    { type: 'link',                  icon: () => null, paletteKey: 'link',        shortcut: undefined },
    { type: 'group',                 icon: () => null, paletteKey: 'group',       shortcut: undefined },
    { type: 'embed',                 icon: () => null, paletteKey: 'embed',       shortcut: undefined },
    { type: 'markdown',              icon: () => null, paletteKey: 'markdown',    shortcut: undefined },
    { type: 'erd-entity',            icon: () => null, paletteKey: 'erdEntity',   shortcut: undefined },
    { type: 'flowchart-start',       icon: () => null, paletteKey: 'fcStart',     shortcut: undefined },
    { type: 'flowchart-end',         icon: () => null, paletteKey: 'fcEnd',       shortcut: undefined },
    { type: 'flowchart-decision',    icon: () => null, paletteKey: 'fcDecision',  shortcut: undefined },
    { type: 'flowchart-process',     icon: () => null, paletteKey: 'fcProcess',   shortcut: undefined },
    { type: 'mindmap-root',          icon: () => null, paletteKey: 'mmRoot',      shortcut: undefined },
    { type: 'mindmap-branch',        icon: () => null, paletteKey: 'mmBranch',    shortcut: undefined },
    { type: 'mindmap-leaf',          icon: () => null, paletteKey: 'mmLeaf',      shortcut: undefined },
    { type: 'sequence-participant',  icon: () => null, paletteKey: 'seqPart',     shortcut: undefined },
    { type: 'org-profile',           icon: () => null, paletteKey: 'orgProfile',  shortcut: undefined },
    { type: 'timeline-event',        icon: () => null, paletteKey: 'tlEvent',     shortcut: undefined },
    { type: 'timeline-milestone',    icon: () => null, paletteKey: 'tlMilestone', shortcut: undefined },
  ],
}));

// ── Import after mocks ───────────────────────────────────────────────────────

import { detectDiagramMode, useNodePalette } from '../useNodePalette';
import { useCanvasStore } from '@/store/canvasStore';
import type { CanvasNode } from '@/types';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeNode(type: string): CanvasNode {
  return { id: `n-${type}`, type, data: { type: type as CanvasNode['type'] }, position: { x: 0, y: 0 } } as unknown as CanvasNode;
}

function setStore(nodes: CanvasNode[], canvasId = mockCanvasId) {
  (useCanvasStore as ReturnType<typeof vi.fn>).mockImplementation(
    (selector: (s: { nodes: CanvasNode[]; canvasId: string }) => unknown) =>
      selector({ nodes, canvasId })
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('detectDiagramMode (pure)', () => {
  it('1. empty canvas → free', () => {
    expect(detectDiagramMode([])).toBe('free');
  });
  it('2. erd-entity → erd', () => {
    expect(detectDiagramMode([makeNode('erd-entity')])).toBe('erd');
  });
  it('3. flowchart-start → flowchart', () => {
    expect(detectDiagramMode([makeNode('flowchart-start')])).toBe('flowchart');
  });
  it('4. mindmap-root → mindmap', () => {
    expect(detectDiagramMode([makeNode('mindmap-root')])).toBe('mindmap');
  });
  it('5. sequence-participant → sequence', () => {
    expect(detectDiagramMode([makeNode('sequence-participant')])).toBe('sequence');
  });
  it('6. org-profile → orgchart', () => {
    expect(detectDiagramMode([makeNode('org-profile')])).toBe('orgchart');
  });
  it('7. timeline-event → timeline', () => {
    expect(detectDiagramMode([makeNode('timeline-event')])).toBe('timeline');
  });
});

describe('useNodePalette', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setStore([], mockCanvasId);
  });

  it('8. initial mode is "free"', () => {
    const { result } = renderHook(() => useNodePalette());
    expect(result.current.mode).toBe('free');
  });

  it('9. handleModeSelect changes mode', () => {
    const { result } = renderHook(() => useNodePalette());
    act(() => { result.current.handleModeSelect('erd'); });
    expect(result.current.mode).toBe('erd');
  });

  it('10. canvasId change resets auto-detect → new nodes re-detected', () => {
    setStore([makeNode('erd-entity')], 'canvas-001');
    const { result, rerender } = renderHook(() => useNodePalette());
    // First render: auto-detects erd
    expect(result.current.mode).toBe('erd');

    // Navigate to new canvas with mindmap nodes
    setStore([makeNode('mindmap-root')], 'canvas-002');
    rerender();
    expect(result.current.mode).toBe('mindmap');
  });

  it('11. nodes with erd-entity → auto-detect mode = "erd"', () => {
    setStore([makeNode('erd-entity'), makeNode('erd-entity')]);
    const { result } = renderHook(() => useNodePalette());
    expect(result.current.mode).toBe('erd');
  });

  it('12. handleModeSelect overrides auto-detect — subsequent node changes do not reset', () => {
    setStore([makeNode('erd-entity')]);
    const { result, rerender } = renderHook(() => useNodePalette());
    expect(result.current.mode).toBe('erd');

    // User manually switches
    act(() => { result.current.handleModeSelect('flowchart'); });
    expect(result.current.mode).toBe('flowchart');

    // More erd nodes added — should NOT re-detect
    setStore([makeNode('erd-entity'), makeNode('erd-entity'), makeNode('erd-entity')]);
    rerender();
    expect(result.current.mode).toBe('flowchart');
  });

  it('13. activeNodeConfigs matches the current mode nodeTypes', () => {
    const { result } = renderHook(() => useNodePalette());
    // default 'free' mode: text, sticky, file, link, group, embed, markdown
    const types = result.current.activeNodeConfigs.map((c) => c.type);
    expect(types).toContain('text');
    expect(types).toContain('sticky');
    expect(types).not.toContain('erd-entity');

    act(() => { result.current.handleModeSelect('erd'); });
    const erdTypes = result.current.activeNodeConfigs.map((c) => c.type);
    expect(erdTypes).toContain('erd-entity');
    expect(erdTypes).not.toContain('sticky');
  });
});
