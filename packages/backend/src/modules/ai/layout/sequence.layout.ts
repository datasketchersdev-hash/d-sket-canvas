/**
 * Sequence Layout Algorithm — Paired Node Model
 *
 * Each message = TWO nodes (sender + receiver) at the SAME y level.
 * AI edges connect sender → receiver (horizontal).
 * Vertical lifelines are auto-generated.
 *
 * Uses x/y hints from AI prompt:
 * - x = participant column index (0, 1, 2, ...)
 * - y = 0 for participant headers, 1+ for messages
 * - Same y = same row → horizontal straight arrows
 *
 * Call-stack color pairing: forward = solid + color, return = dashed + same color.
 * Lifeline edges: solid, neutral color, no arrows.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities';
import {
  BaseLayoutAlgorithm,
  LayoutConfig,
  LayoutResult,
  DEFAULT_LAYOUT_CONFIG,
} from './layout.interface';

/** JSON Canvas color codes, cycled for request/response pairs */
const PAIR_COLORS = ['1', '2', '3', '4', '5', '6'];

@Injectable()
export class SequenceLayout extends BaseLayoutAlgorithm {
  readonly name = 'sequence';
  readonly displayName = 'Sequence Layout';
  readonly description =
    'Sequence diagram layout with participant columns and paired horizontal message steps';

  apply(nodes: CanvasNode[], edges: CanvasEdge[], config?: LayoutConfig): LayoutResult {
    const startTime = Date.now();
    const finalConfig = { ...DEFAULT_LAYOUT_CONFIG, ...config };

    if (nodes.length === 0) {
      return {
        nodes: [],
        edges: [],
        bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
        metadata: this.createMetadata(0, 0, startTime),
      };
    }

    const hSpacing = finalConfig.horizontalSpacing ?? 300;
    const vSpacing = finalConfig.verticalSpacing ?? 80;
    const padding = finalConfig.padding ?? 50;

    // 1. Classify nodes: participants (y===0) vs steps (y>0)
    let participants = nodes.filter(n => n.y === 0);
    let steps = nodes.filter(n => n.y > 0);

    // 2. Fallback: if no participants or no steps, infer from edge structure
    if (participants.length === 0 || steps.length === 0) {
      const incomingSet = new Set(edges.map(e => e.toNode));
      const outgoingSet = new Set(edges.map(e => e.fromNode));
      const nodesWithEdges = new Set([...incomingSet, ...outgoingSet]);
      const nodesWithoutEdges = nodes.filter(n => !nodesWithEdges.has(n.id));

      if (nodesWithoutEdges.length > 0) {
        participants = nodesWithoutEdges;
        steps = nodes.filter(n => nodesWithEdges.has(n.id));
      } else {
        participants = nodes.filter(n => !incomingSet.has(n.id));
        steps = nodes.filter(n => incomingSet.has(n.id));
      }

      if (participants.length === 0 && nodes.length > 0) {
        const firstNode = nodes[0];
        if (firstNode) participants = [firstNode];
        steps = nodes.slice(1);
      }
    }

    // 3. Sort participants by x hint, then by original order
    participants.sort((a, b) => a.x - b.x || nodes.indexOf(a) - nodes.indexOf(b));

    // 4. Sort steps by y hint (chronological), then by x
    steps.sort((a, b) => a.y - b.y || a.x - b.x);

    // 5. Calculate column dimensions
    const columnSlotWidth = Math.max(
      ...participants.map(n => n.width),
      ...steps.map(n => n.width),
      200,
    );
    const columnWidth = columnSlotWidth + hSpacing;

    // 6. Compute column center X positions
    const columnCenterXs: number[] = [];
    for (let i = 0; i < participants.length; i++) {
      columnCenterXs[i] = padding + i * columnWidth + columnSlotWidth / 2;
    }

    // 7. Position participants across the top row
    const positionedNodes: CanvasNode[] = [];
    const participantIdToCol = new Map<string, number>();

    participants.forEach((node, colIndex) => {
      const columnCenter =
        columnCenterXs[colIndex] ?? padding + colIndex * columnWidth + columnSlotWidth / 2;
      const x = columnCenter - node.width / 2;
      const y = padding;
      participantIdToCol.set(node.id, colIndex);
      positionedNodes.push({ ...node, x, y });
    });

    // 8. Assign each step to a column.
    // #1163: Replaces the naive x-hint→fallback-to-0 logic with a 5-phase
    // algorithm that handles LLM-emitted pixel coordinates (e.g., x=-845)
    // that are not valid column indices.
    const stepColMap = this.assignStepColumns(
      steps,
      participants,
      participantIdToCol,
      edges,
      nodes,
    );

    // 9. Assign rows based on y hint (same y = same row = horizontal pair)
    const yValues = [...new Set(steps.map(s => Math.round(s.y)))].sort((a, b) => a - b);
    const yToRow = new Map(yValues.map((y, idx) => [y, idx]));
    const rowMap = new Map<string, number>();
    for (const step of steps) {
      rowMap.set(step.id, yToRow.get(Math.round(step.y)) ?? 0);
    }

    const participantMaxHeight =
      participants.length > 0 ? Math.max(...participants.map(n => n.height)) : 80;
    const stepStartY = padding + participantMaxHeight + vSpacing;
    const stepMaxHeight = steps.length > 0 ? Math.max(...steps.map(n => n.height)) : 50;
    const rowHeight = stepMaxHeight + vSpacing;

    // Position steps using y-based row assignments
    for (const step of steps) {
      const row = rowMap.get(step.id) ?? 0;
      const col = stepColMap.get(step.id) ?? 0;
      const cx = columnCenterXs[col] ?? padding + col * columnWidth + columnSlotWidth / 2;
      const x = cx - step.width / 2;
      const y = stepStartY + row * rowHeight;

      positionedNodes.push({ ...step, x, y });
    }

    // 10. Compute call-stack color pairing for edges
    const edgeStyles = this.computeCallStackColors(steps, stepColMap, edges);

    // 11. Generate lifeline edges (vertical connections within same column)
    const lifelineEdges = this.generateLifelineEdges(
      participants,
      steps,
      stepColMap,
      rowMap,
      edges,
    );

    // 12. Route edges + apply color/dashed styles
    const nodeMap = new Map(positionedNodes.map(n => [n.id, n]));
    const halfColumn = columnWidth / 2;

    const finalEdges = edges.map(edge => {
      const from = nodeMap.get(edge.fromNode);
      const to = nodeMap.get(edge.toNode);
      if (!from || !to) return edge;

      const fromCX = from.x + from.width / 2;
      const toCX = to.x + to.width / 2;
      const fromCY = from.y + from.height / 2;
      const toCY = to.y + to.height / 2;
      const dx = Math.abs(fromCX - toCX);

      let fromSide: 'top' | 'right' | 'bottom' | 'left';
      let toSide: 'top' | 'right' | 'bottom' | 'left';
      let edgeType: 'straight' | 'smoothstep';

      if (dx < halfColumn) {
        // Same column — vertical connection
        if (fromCY < toCY) {
          fromSide = 'bottom';
          toSide = 'top';
        } else {
          fromSide = 'top';
          toSide = 'bottom';
        }
        edgeType = 'straight';
      } else {
        // Cross-column — horizontal (paired nodes share a row)
        const goingRight = fromCX < toCX;
        fromSide = goingRight ? 'right' : 'left';
        toSide = goingRight ? 'left' : 'right';
        // Same row → straight, different row (fallback) → smoothstep
        const sameRow = Math.abs(fromCY - toCY) < rowHeight / 2;
        edgeType = sameRow ? 'straight' : 'smoothstep';
      }

      // Apply call-stack color/dashed styles
      const style = edgeStyles.get(edge.id);
      const color = style?.color ?? edge.color;
      const dashed = style?.dashed ?? undefined;

      return {
        ...edge,
        fromSide,
        toSide,
        fromEnd: 'none' as const,
        toEnd: 'arrow' as const,
        edgeType,
        color,
        dashed,
      };
    });

    // 13. Combine AI edges + lifeline edges
    const allEdges = [...finalEdges, ...lifelineEdges];

    return {
      nodes: positionedNodes,
      edges: allEdges,
      bounds: this.calculateBounds(positionedNodes),
      metadata: this.createMetadata(nodes.length, allEdges.length, startTime),
    };
  }

  /**
   * Assign each message step to a participant column index.
   *
   * #1163: Five-phase algorithm that handles LLM-emitted pixel coordinates
   * (e.g., all x=-845) that are not valid column indices. The previous logic
   * would silently default everything to column 0, stacking all messages in
   * one column visually.
   *
   * Phase 1 — Valid x hints: if x is already a valid column index use it.
   * Phase 2 — BFS propagation: spread column assignments through the edge graph.
   *           Horizontal edges (fromSide=right/left) imply DIFFERENT columns;
   *           vertical edges (fromSide=top/bottom) imply the SAME column.
   * Phase 3 — y-row pairing: two steps at the same y level form a message pair
   *           and must be in different columns. Resolve by edge direction.
   * Phase 4 — Final fallback: any remaining unresolved steps → column 0.
   * Phase 5 — Round-robin redistribute: if >SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD%
   *           (default 80) of steps landed in one column AND ≥2 participant columns
   *           exist, iterate rows in chain order (y ascending) and assign columns
   *           cyclically (0, 1, 2, …, 0, 1, 2, …). Preserves temporal ordering.
   */
  private assignStepColumns(
    steps: CanvasNode[],
    participants: CanvasNode[],
    _participantIdToCol: Map<string, number>,
    edges: CanvasEdge[],
    _originalNodes: CanvasNode[],
  ): Map<string, number> {
    const stepColMap = new Map<string, number>();
    const nCols = Math.max(participants.length, 1);
    const stepIds = new Set(steps.map(s => s.id));

    // ── Phase 1: Valid x-column hints ────────────────────────────────────────
    // Track how many steps provided valid column hints (used by Phase 5 guard).
    let validHintCount = 0;
    for (const step of steps) {
      const hint = Math.round(step.x);
      if (hint >= 0 && hint < nCols) {
        stepColMap.set(step.id, hint);
        validHintCount++;
      }
    }

    // ── Build adjacency for BFS ───────────────────────────────────────────────
    // isHorizSender: true = this node is the sender on a horizontal edge (→ neighbor is receiver)
    //                false = this node is the receiver on a horizontal edge (→ neighbor is sender)
    //                null = vertical / internal edge (same column)
    type AdjEntry = { neighbor: string; isHorizSender: boolean | null };
    const adj = new Map<string, AdjEntry[]>();
    for (const step of steps) adj.set(step.id, []);

    for (const edge of edges) {
      if (!stepIds.has(edge.fromNode) || !stepIds.has(edge.toNode)) continue;
      const horiz = edge.fromSide === 'right' || edge.fromSide === 'left';
      adj.get(edge.fromNode)?.push({ neighbor: edge.toNode, isHorizSender: horiz ? true : null });
      adj.get(edge.toNode)?.push({ neighbor: edge.fromNode, isHorizSender: horiz ? false : null });
    }

    // ── Phase 2: BFS propagation from assigned nodes ──────────────────────────
    const visited = new Set<string>(stepColMap.keys());
    this.bfsPropagate([...stepColMap.keys()], visited, stepColMap, adj, nCols);

    // ── Phase 3: y-row pair assignment for still-unassigned steps ────────────
    const unassigned = steps.filter(s => !stepColMap.has(s.id));
    if (unassigned.length > 0) {
      const yGroups = new Map<number, CanvasNode[]>();
      for (const s of unassigned) {
        const y = Math.round(s.y);
        const g = yGroups.get(y) ?? [];
        g.push(s);
        yGroups.set(y, g);
      }

      // #1172: Use a cycling column cursor for pairs so that, with N participants,
      // pairs are distributed across all N columns rather than always col0/col1.
      // Singletons (orphan steps with no horizontal partner) stay at col0 — they
      // represent a "catch-all" column and Phase 5 will redistribute them if needed.
      let p3ColCursor = 0;

      // Process groups in ascending y order so the cycling follows chain order.
      const sortedGroups = [...yGroups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);

      for (const group of sortedGroups) {
        if (group.length === 1) {
          const step = group[0];
          if (step) stepColMap.set(step.id, 0);
        } else if (group.length === 2) {
          const [a, b] = group;
          if (!a || !b) continue;

          // Prefer edge direction: sender → p3ColCursor, receiver → p3ColCursor+1
          const edge = edges.find(
            e =>
              (e.fromNode === a.id && e.toNode === b.id) ||
              (e.fromNode === b.id && e.toNode === a.id),
          );
          const senderNode = edge ? (edge.fromNode === a.id ? a : b) : a;
          const receiverNode = senderNode === a ? b : a;
          const senderCol = p3ColCursor % nCols;
          const receiverCol = (p3ColCursor + 1) % nCols;
          stepColMap.set(senderNode.id, senderCol);
          // Guarantee different columns even when nCols === 1 (degenerate case)
          stepColMap.set(
            receiverNode.id,
            receiverCol === senderCol ? Math.min(senderCol + 1, nCols - 1) : receiverCol,
          );
          p3ColCursor += 2;
        } else {
          // Spread across columns
          group.forEach((s, i) => stepColMap.set(s.id, i % nCols));
        }
      }

      // Re-propagate BFS from newly assigned nodes
      const newQueue = unassigned
        .filter(s => stepColMap.has(s.id) && !visited.has(s.id))
        .map(s => s.id);
      newQueue.forEach(id => visited.add(id));
      this.bfsPropagate(newQueue, visited, stepColMap, adj, nCols);
    }

    // ── Phase 4: Final fallback ───────────────────────────────────────────────
    for (const step of steps) {
      if (!stepColMap.has(step.id)) stepColMap.set(step.id, 0);
    }

    // ── Phase 5: Round-robin fallback when single column dominates ───────────
    //
    // #1172: If any column holds more than SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD%
    // (default 80) of all message steps, the BFS/pairing phases have failed to
    // distribute them. We fall back to round-robin: iterate rows in chain order
    // (sorted by y) and assign columns cyclically (0, 1, 2, ..., 0, 1, 2, ...).
    // This guarantees each participant column gets approximately equal traffic
    // while preserving the temporal ordering of the original diagram.
    //
    // Set SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD=100 (env) to disable.
    const rrThresholdPct = parseFloat(process.env.SEQUENCE_LAYOUT_ROUND_ROBIN_THRESHOLD ?? '80');
    const rrThreshold = rrThresholdPct / 100;

    // Guard: only fire when the LLM provided NO valid column hints at all.
    // If even one step had a valid x-index (validHintCount > 0), trust that the
    // BFS/pairing phases have already made reasonable column choices.
    if (validHintCount === 0 && nCols >= 2 && steps.length >= 2) {
      const counts = new Map<number, number>();
      for (const c of stepColMap.values()) counts.set(c, (counts.get(c) ?? 0) + 1);
      const maxEntry = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];

      if (maxEntry && maxEntry[1] / steps.length > rrThreshold) {
        // Wipe and rebuild with round-robin column assignment
        stepColMap.clear();

        // Build y-groups sorted by ascending y (chain/temporal order)
        const yGroups = new Map<number, CanvasNode[]>();
        for (const s of steps) {
          const y = Math.round(s.y);
          const g = yGroups.get(y) ?? [];
          g.push(s);
          yGroups.set(y, g);
        }
        const sortedGroups = [...yGroups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);

        // Assign columns round-robin: each row advances the cursor by the
        // number of distinct nodes in that row (typically 2 for a pair).
        let colCursor = 0;
        for (const group of sortedGroups) {
          if (group.length === 1) {
            const step = group[0];
            if (!step) continue;

            stepColMap.set(step.id, colCursor % nCols);
            colCursor += 1;
          } else {
            // Determine sender/receiver by edge direction
            const [a, b] = group;
            if (!a || !b) continue;

            const pairEdge = edges.find(
              e =>
                (e.fromNode === a.id && e.toNode === b.id) ||
                (e.fromNode === b.id && e.toNode === a.id),
            );
            const sender = pairEdge ? (pairEdge.fromNode === a.id ? a : b) : a;
            const receiver = sender === a ? b : a;

            const senderCol = colCursor % nCols;
            const receiverCol = (colCursor + 1) % nCols;
            stepColMap.set(sender.id, senderCol);
            // Guarantee sender ≠ receiver column even when nCols === 1 (edge case)
            stepColMap.set(
              receiver.id,
              receiverCol === senderCol ? Math.min(senderCol + 1, nCols - 1) : receiverCol,
            );

            // Spread any extra nodes in this row
            group.slice(2).forEach((s, i) => {
              stepColMap.set(s.id, (colCursor + 2 + i) % nCols);
            });

            colCursor += 2;
          }
        }

        // Fallback for any steps still unassigned (should not occur)
        for (const step of steps) {
          if (!stepColMap.has(step.id)) stepColMap.set(step.id, 0);
        }
      }
    }

    return stepColMap;
  }

  /**
   * BFS column propagation through the step adjacency graph.
   *
   * Horizontal edges imply DIFFERENT columns (sender → col+1, receiver → col-1).
   * Vertical / internal edges imply the SAME column.
   */
  private bfsPropagate(
    initialQueue: string[],
    visited: Set<string>,
    stepColMap: Map<string, number>,
    adj: Map<string, Array<{ neighbor: string; isHorizSender: boolean | null }>>,
    nCols: number,
  ): void {
    const queue = [...initialQueue];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curCol = stepColMap.get(cur)!;

      for (const { neighbor, isHorizSender } of adj.get(cur) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);

        let col: number;
        if (isHorizSender === true) {
          // cur is sender → neighbor (receiver) is in a different column
          col = Math.min(curCol + 1, nCols - 1);
          if (col === curCol) col = Math.max(0, curCol - 1);
        } else if (isHorizSender === false) {
          // cur is receiver → neighbor (sender) is in a different column
          col = Math.max(curCol - 1, 0);
          if (col === curCol) col = Math.min(nCols - 1, curCol + 1);
        } else {
          // vertical / internal → same column
          col = curCol;
        }

        stepColMap.set(neighbor, col);
        queue.push(neighbor);
      }
    }
  }

  /**
   * Call-stack based color pairing for request/response edges.
   *
   * Sorts edges by source node's y hint, then applies call-stack:
   * - Forward (target col not on stack[-2]): push, new color, dashed=false
   * - Return (target col matches stack[-2]): pop, reuse color, dashed=true
   */
  private computeCallStackColors(
    steps: CanvasNode[],
    stepColMap: Map<string, number>,
    edges: CanvasEdge[],
  ): Map<string, { color: string; dashed: boolean }> {
    const result = new Map<string, { color: string; dashed: boolean }>();
    const stepIds = new Set(steps.map(s => s.id));
    const stepYMap = new Map(steps.map(s => [s.id, s.y]));

    // Filter to step-to-step edges, sorted by source y hint
    const messageEdges = edges
      .filter(e => stepIds.has(e.fromNode) && stepIds.has(e.toNode))
      .sort((a, b) => (stepYMap.get(a.fromNode) ?? 0) - (stepYMap.get(b.fromNode) ?? 0));

    if (messageEdges.length === 0) return result;

    const stack: { col: number; color: string }[] = [];
    const firstMessageEdge = messageEdges[0];
    if (!firstMessageEdge) return result;

    const firstSenderCol = stepColMap.get(firstMessageEdge.fromNode) ?? 0;
    stack.push({ col: firstSenderCol, color: '' });

    let colorIndex = 0;

    for (const edge of messageEdges) {
      const fromCol = stepColMap.get(edge.fromNode) ?? 0;
      const toCol = stepColMap.get(edge.toNode) ?? 0;

      if (fromCol === toCol) {
        // Internal processing (same column) — inherit current context color
        const top = stack.at(-1);
        const topColor =
          top?.color || PAIR_COLORS[colorIndex++ % PAIR_COLORS.length] || PAIR_COLORS[0] || '1';
        result.set(edge.id, { color: topColor, dashed: false });
        continue;
      }

      // Check if return: target matches stack[-2] column
      const returnTarget = stack.at(-2);
      const isReturn = returnTarget?.col === toCol;

      if (isReturn) {
        const popped = stack.pop()!;
        result.set(edge.id, { color: popped.color, dashed: true });
      } else {
        const color = PAIR_COLORS[colorIndex % PAIR_COLORS.length] || PAIR_COLORS[0] || '1';
        colorIndex++;
        stack.push({ col: toCol, color });
        result.set(edge.id, { color, dashed: false });
      }
    }

    return result;
  }

  /**
   * Generate lifeline edges: vertical straight lines connecting same-column steps.
   *
   * For each column: participant -> first step, step[i] -> step[i+1].
   * No arrow heads, solid line, neutral color.
   * Skips if AI already generated a same from->to edge.
   */
  private generateLifelineEdges(
    participants: CanvasNode[],
    steps: CanvasNode[],
    stepColMap: Map<string, number>,
    rowMap: Map<string, number>,
    existingEdges: CanvasEdge[],
  ): CanvasEdge[] {
    const existingPairs = new Set(existingEdges.map(e => `${e.fromNode}->${e.toNode}`));
    const lifelineEdges: CanvasEdge[] = [];

    // Group steps by column, sorted by row
    const columnSteps = new Map<number, CanvasNode[]>();
    for (const step of steps) {
      const col = stepColMap.get(step.id) ?? 0;
      const group = columnSteps.get(col) || [];
      group.push(step);
      columnSteps.set(col, group);
    }

    for (const [, group] of columnSteps) {
      group.sort((a, b) => (rowMap.get(a.id) ?? 0) - (rowMap.get(b.id) ?? 0));
    }

    for (let colIdx = 0; colIdx < participants.length; colIdx++) {
      const participant = participants[colIdx];
      const stepsInCol = columnSteps.get(colIdx);
      if (!participant) continue;
      if (!stepsInCol || stepsInCol.length === 0) continue;

      // Participant -> first step in this column
      const firstStep = stepsInCol[0];
      if (!firstStep) continue;
      const pairKey0 = `${participant.id}->${firstStep.id}`;
      if (!existingPairs.has(pairKey0)) {
        lifelineEdges.push({
          id: `ll-${participant.id}-${firstStep.id}`,
          fromNode: participant.id,
          toNode: firstStep.id,
          fromSide: 'bottom',
          toSide: 'top',
          fromEnd: 'none',
          toEnd: 'none',
          edgeType: 'straight',
        });
      }

      // Step[i] -> Step[i+1] within same column
      for (let i = 0; i < stepsInCol.length - 1; i++) {
        const fromStep = stepsInCol[i];
        const toStep = stepsInCol[i + 1];
        if (!fromStep || !toStep) continue;

        const pairKey = `${fromStep.id}->${toStep.id}`;
        if (!existingPairs.has(pairKey)) {
          lifelineEdges.push({
            id: `ll-${fromStep.id}-${toStep.id}`,
            fromNode: fromStep.id,
            toNode: toStep.id,
            fromSide: 'bottom',
            toSide: 'top',
            fromEnd: 'none',
            toEnd: 'none',
            edgeType: 'straight',
          });
        }
      }
    }

    return lifelineEdges;
  }
}
