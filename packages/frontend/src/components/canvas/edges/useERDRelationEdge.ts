import { useMemo } from 'react';
import { getStraightPath } from '@xyflow/react';

type ERDCardinality = 'one' | 'zero-one' | 'many' | 'zero-many';

export interface ERDRelationEdgeData extends Record<string, unknown> {
  label?: string;
  sourceCardinality?: ERDCardinality;
  targetCardinality?: ERDCardinality;
}

function erdMarkerUrl(edgeId: string, cardinality: ERDCardinality, isStart: boolean): string {
  const suffix = isStart ? '-start' : '';
  return `url(#${edgeId}-erd-${cardinality}${suffix})`;
}

function isERDRelationEdgeData(v: unknown): v is ERDRelationEdgeData {
  if (v === null || typeof v !== 'object') return false;
  const candidate = v as Partial<ERDRelationEdgeData>;
  return (
    (candidate.sourceCardinality === undefined || typeof candidate.sourceCardinality === 'string') &&
    (candidate.targetCardinality === undefined || typeof candidate.targetCardinality === 'string') &&
    (candidate.label === undefined || typeof candidate.label === 'string')
  );
}

export function useERDRelationEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: {
  id: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  data?: ERDRelationEdgeData;
  selected?: boolean;
}) {
  const edgeData = isERDRelationEdgeData(data) ? data : undefined;

  const [edgePath, labelX, labelY] = getStraightPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });

  const color = selected ? 'var(--color-teal-600, #0d9488)' : 'var(--color-teal-500, #14b8a6)';
  const strokeWidth = selected ? 3 : 2;

  const sourceCardinality = edgeData?.sourceCardinality ?? 'one';
  const targetCardinality = edgeData?.targetCardinality ?? 'many';

  const markerStart = useMemo(
    () => erdMarkerUrl(id, sourceCardinality, true),
    [id, sourceCardinality],
  );
  const markerEnd = useMemo(
    () => erdMarkerUrl(id, targetCardinality, false),
    [id, targetCardinality],
  );

  return {
    edgePath,
    labelX,
    labelY,
    color,
    strokeWidth,
    sourceCardinality,
    targetCardinality,
    markerStart,
    markerEnd,
    edgeData,
  };
}
