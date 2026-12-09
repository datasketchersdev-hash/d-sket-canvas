/**
 * useNodeSearch Unit Tests — #1209 MVVM ViewModel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import { replaceInNodeData } from '../useNodeSearch';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockSetCenter = vi.fn();

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({ setCenter: mockSetCenter }),
}));

const mockUpdateNode = vi.fn();
const sampleNodes = [
  { id: 'n1', position: { x: 0, y: 0 }, width: 200, height: 80, data: { text: 'Hello world', label: '' } },
  { id: 'n2', position: { x: 300, y: 0 }, width: 200, height: 80, data: { text: 'No match here', label: '' } },
  { id: 'n3', position: { x: 600, y: 0 }, width: 200, height: 80, data: { text: 'WORLD domination', label: '' } },
];

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: (selector: (s: unknown) => unknown) =>
    selector({ nodes: sampleNodes, updateNode: mockUpdateNode }),
}));

import { useNodeSearch } from '../useNodeSearch';

describe('useNodeSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('filters matches case-insensitively, navigates with goNext/goPrev (wrap), and replaceInNodeData escapes regex', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useNodeSearch({ isOpen: true, onClose }));

    // 초기 매치 없음
    expect(result.current.matches).toHaveLength(0);
    expect(result.current.currentIndex).toBe(0);

    // 'world' 검색 — n1, n3 (대소문자 무시)
    act(() => result.current.setQuery('world'));
    expect(result.current.matches.map((n) => n.id)).toEqual(['n1', 'n3']);
    expect(result.current.currentIndex).toBe(0);

    // goNext → currentIndex=1 + setCenter 호출
    act(() => result.current.goNext());
    expect(result.current.currentIndex).toBe(1);
    expect(mockSetCenter).toHaveBeenLastCalledWith(
      600 + 100, // x + width/2
      0 + 40,    // y + height/2
      { duration: 300, zoom: 1.2 },
    );

    // goNext 한 번 더 → wrap → currentIndex=0
    act(() => result.current.goNext());
    expect(result.current.currentIndex).toBe(0);

    // goPrev → wrap → currentIndex=1 (매치 2개)
    act(() => result.current.goPrev());
    expect(result.current.currentIndex).toBe(1);

    // replaceInNodeData — 정규식 이스케이프 + case-insensitive 전체 치환
    const replaced = replaceInNodeData(
      { text: 'a.b A.B a.b', label: 'unrelated', other: 'a.b' },
      'a.b',
      'X',
    );
    expect(replaced.text).toBe('X X X');
    expect(replaced.label).toBe('unrelated');
    expect(replaced.other).toBe('a.b'); // 'other' 키는 치환 대상 아님
  });
});
