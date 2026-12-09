/**
 * SmartEdge — automatically routes to the nearest node handle
 *
 * On every render it reads the live node positions from the React Flow store
 * (via `useNodes()`), recalculates which of the four handles (top/right/bottom/left)
 * is closest to the opposite node, then delegates all visual rendering to
 * `DefaultEdge` with the overridden coordinates and positions.
 *
 * Because the calculation is driven by `useNodes()` — which is reactive — the
 * edge path automatically updates whenever either endpoint node is moved.
 */

import { memo } from 'react';
import { type EdgeProps } from '@xyflow/react';

import type { CanvasEdge } from '@/types';
import DefaultEdge from './DefaultEdge';
import { useSmartEdge } from '@/hooks/useSmartEdge';

// ─────────────────────────────────────────────────────────────────────────────

function SmartEdge(props: EdgeProps<CanvasEdge>) {
  const { resolvedProps } = useSmartEdge(props);
  return <DefaultEdge {...resolvedProps} />;
}

export default memo(SmartEdge);
