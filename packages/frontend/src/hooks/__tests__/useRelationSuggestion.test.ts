/**
 * useRelationSuggestion Unit Tests — #1155-5 MVVM TDD
 *
 * 검증 목록:
 * 1. 초기 상태 — excludedEntityIds/excludedRelationIds 모두 빈 Set
 * 2. toggleEntity — 엔티티 제외 토글 (추가/제거)
 * 3. toggleRelation — 관계 제외 토글
 * 4. acceptedEntities — excludedEntityIds 기반 파생
 * 5. acceptedRelations — excludedRelationIds + excludedEntityIds(source/target) 복합 필터
 * 6. handleSelectAll — 모든 제외 초기화
 * 7. handleDeselectAll — 모든 엔티티/관계 제외
 * 8. handleAccept — acceptedEntities/acceptedRelations 기반 onAccept 호출
 * 9. acceptedEntities.length === 0 → handleAccept는 onAccept 미호출
 * 10. 관계의 source entity가 제외되면 해당 관계도 acceptedRelations에서 제외
 * 11. 관계의 target entity가 제외되면 해당 관계도 acceptedRelations에서 제외
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import { useRelationSuggestion } from '../useRelationSuggestion';
import type { RelationExtractionResult, SuggestedNode, SuggestedEdge } from '@/lib/api/meeting';

// ── Test data ────────────────────────────────────────────────────────────────

function makeResult(
  overrides: Partial<RelationExtractionResult> = {}
): RelationExtractionResult {
  return {
    entities: [
      { id: 'e1', label: 'Alice', type: 'person', description: 'Developer' },
      { id: 'e2', label: 'Backend', type: 'system', description: 'API server' },
      { id: 'e3', label: 'Task-A', type: 'task', description: 'Fix bug' },
    ],
    relations: [
      { id: 'r1', source: 'e1', target: 'e2', label: 'uses' },
      { id: 'r2', source: 'e2', target: 'e3', label: 'depends on' },
    ],
    suggestedNodes: [
      { id: 'e1', type: 'text', data: { label: 'Alice' } } as unknown as SuggestedNode,
      { id: 'e2', type: 'text', data: { label: 'Backend' } } as unknown as SuggestedNode,
      { id: 'e3', type: 'text', data: { label: 'Task-A' } } as unknown as SuggestedNode,
    ],
    suggestedEdges: [
      { id: 'r1', source: 'e1', target: 'e2', label: 'uses' } as unknown as SuggestedEdge,
      { id: 'r2', source: 'e2', target: 'e3', label: 'depends on' } as unknown as SuggestedEdge,
    ],
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useRelationSuggestion', () => {
  const mockOnAccept = vi.fn();
  const mockOnReject = vi.fn();
  const mockOnClose = vi.fn();

  beforeEach(() => vi.clearAllMocks());

  it('1. 초기 상태 — excludedEntityIds/excludedRelationIds 모두 빈 Set', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    expect(result.current.excludedEntityIds.size).toBe(0);
    expect(result.current.excludedRelationIds.size).toBe(0);
  });

  it('2. toggleEntity — 엔티티 제외 토글 (추가/제거)', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.toggleEntity('e1'));
    expect(result.current.excludedEntityIds.has('e1')).toBe(true);
    act(() => result.current.toggleEntity('e1'));
    expect(result.current.excludedEntityIds.has('e1')).toBe(false);
  });

  it('3. toggleRelation — 관계 제외 토글', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.toggleRelation('r1'));
    expect(result.current.excludedRelationIds.has('r1')).toBe(true);
    act(() => result.current.toggleRelation('r1'));
    expect(result.current.excludedRelationIds.has('r1')).toBe(false);
  });

  it('4. acceptedEntities — excludedEntityIds 기반 파생', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    expect(result.current.acceptedEntities).toHaveLength(3);
    act(() => result.current.toggleEntity('e2'));
    expect(result.current.acceptedEntities).toHaveLength(2);
    expect(result.current.acceptedEntities.find((e) => e.id === 'e2')).toBeUndefined();
  });

  it('5. acceptedRelations — excludedRelationIds 기반 파생', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    expect(result.current.acceptedRelations).toHaveLength(2);
    act(() => result.current.toggleRelation('r1'));
    expect(result.current.acceptedRelations).toHaveLength(1);
  });

  it('6. handleSelectAll — 모든 제외 초기화', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => {
      result.current.toggleEntity('e1');
      result.current.toggleRelation('r1');
    });
    act(() => result.current.handleSelectAll());
    expect(result.current.excludedEntityIds.size).toBe(0);
    expect(result.current.excludedRelationIds.size).toBe(0);
  });

  it('7. handleDeselectAll — 모든 엔티티/관계 제외', () => {
    const result2 = makeResult();
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: result2, onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.handleDeselectAll());
    expect(result.current.excludedEntityIds.size).toBe(3);
    expect(result.current.excludedRelationIds.size).toBe(2);
    expect(result.current.acceptedEntities).toHaveLength(0);
    expect(result.current.acceptedRelations).toHaveLength(0);
  });

  it('8. handleAccept — acceptedEntities/acceptedRelations 기반 onAccept 호출', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.handleAccept());
    expect(mockOnAccept).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: 'e1' }),
        expect.objectContaining({ id: 'e2' }),
        expect.objectContaining({ id: 'e3' }),
      ]),
      expect.arrayContaining([
        expect.objectContaining({ id: 'r1' }),
        expect.objectContaining({ id: 'r2' }),
      ]),
    );
  });

  it('9. acceptedEntities.length === 0 → handleAccept는 onAccept 미호출', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.handleDeselectAll());
    act(() => result.current.handleAccept());
    expect(mockOnAccept).not.toHaveBeenCalled();
  });

  it('10. source entity 제외 → 해당 관계도 acceptedRelations에서 제외', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.toggleEntity('e1')); // e1은 r1의 source
    expect(result.current.acceptedRelations.find((r) => r.id === 'r1')).toBeUndefined();
    expect(result.current.acceptedRelations.find((r) => r.id === 'r2')).toBeDefined(); // r2 unaffected
  });

  it('11. target entity 제외 → 해당 관계도 acceptedRelations에서 제외', () => {
    const { result } = renderHook(() =>
      useRelationSuggestion({ result: makeResult(), onAccept: mockOnAccept, onReject: mockOnReject, onClose: mockOnClose })
    );
    act(() => result.current.toggleEntity('e3')); // e3은 r2의 target
    expect(result.current.acceptedRelations.find((r) => r.id === 'r2')).toBeUndefined();
    expect(result.current.acceptedRelations.find((r) => r.id === 'r1')).toBeDefined(); // r1 unaffected
  });
});
