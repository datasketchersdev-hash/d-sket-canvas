/**
 * useRelationSuggestion — #1155-5 MVVM ViewModel
 *
 * RelationSuggestionPanel 컴포넌트의 모든 비즈니스 로직 캡슐화:
 * - excludedEntityIds / excludedRelationIds 토글 상태
 * - acceptedEntities / acceptedRelations 파생 계산
 *   (관계의 source/target entity 제외 시 해당 관계도 자동 제외)
 * - handleSelectAll / handleDeselectAll
 * - handleAccept (acceptedEntities가 없으면 onAccept 미호출)
 *
 * View(RelationSuggestionPanel.tsx)는 이 훅 결과만 소비.
 */

import { useState, useCallback, useMemo } from 'react';

import type {
  RelationExtractionResult,
  SuggestedNode,
  SuggestedEdge,
} from '@/lib/api/meeting';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface UseRelationSuggestionOptions {
  result: RelationExtractionResult;
  onAccept: (nodes: SuggestedNode[], edges: SuggestedEdge[]) => void;
  onReject: () => void;
  onClose: () => void;
}

export interface UseRelationSuggestionResult {
  // Exclusion state
  excludedEntityIds: Set<string>;
  excludedRelationIds: Set<string>;
  toggleEntity: (id: string) => void;
  toggleRelation: (id: string) => void;

  // Derived
  acceptedEntities: RelationExtractionResult['entities'];
  acceptedRelations: RelationExtractionResult['relations'];

  // Bulk actions
  handleSelectAll: () => void;
  handleDeselectAll: () => void;

  // Confirm
  handleAccept: () => void;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useRelationSuggestion({
  result,
  onAccept,
}: UseRelationSuggestionOptions): UseRelationSuggestionResult {
  const [excludedEntityIds, setExcludedEntityIds] = useState<Set<string>>(new Set());
  const [excludedRelationIds, setExcludedRelationIds] = useState<Set<string>>(new Set());

  const toggleEntity = useCallback((id: string) => {
    setExcludedEntityIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleRelation = useCallback((id: string) => {
    setExcludedRelationIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const acceptedEntities = useMemo(
    () => result.entities.filter((e) => !excludedEntityIds.has(e.id)),
    [result.entities, excludedEntityIds],
  );

  const acceptedRelations = useMemo(
    () =>
      result.relations.filter((r) => {
        if (excludedRelationIds.has(r.id)) return false;
        if (excludedEntityIds.has(r.source) || excludedEntityIds.has(r.target)) return false;
        return true;
      }),
    [result.relations, excludedRelationIds, excludedEntityIds],
  );

  const handleSelectAll = useCallback(() => {
    setExcludedEntityIds(new Set());
    setExcludedRelationIds(new Set());
  }, []);

  const handleDeselectAll = useCallback(() => {
    setExcludedEntityIds(new Set(result.entities.map((e) => e.id)));
    setExcludedRelationIds(new Set(result.relations.map((r) => r.id)));
  }, [result.entities, result.relations]);

  const handleAccept = useCallback(() => {
    if (acceptedEntities.length === 0) return;
    const acceptedEntityIds = new Set(acceptedEntities.map((e) => e.id));
    const acceptedRelationIds = new Set(acceptedRelations.map((r) => r.id));
    const nodes = result.suggestedNodes.filter((n) => acceptedEntityIds.has(n.id));
    const edges = result.suggestedEdges.filter((e) => acceptedRelationIds.has(e.id));
    onAccept(nodes, edges);
  }, [acceptedEntities, acceptedRelations, result, onAccept]);

  return {
    excludedEntityIds,
    excludedRelationIds,
    toggleEntity,
    toggleRelation,
    acceptedEntities,
    acceptedRelations,
    handleSelectAll,
    handleDeselectAll,
    handleAccept,
  };
}
