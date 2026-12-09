/**
 * Conflict Resolver
 *
 * Classifies incoming operation:conflict events and decides whether the
 * conflict can be resolved automatically or requires user interaction.
 *
 * Auto-merge rules (no dialog shown):
 *  - position conflicts: last-write-wins by timestamp
 *  - content conflicts on non-overlapping fields: field-level merge
 *
 * Manual resolution required:
 *  - delete vs update
 *  - content conflicts on the same field with different values
 *  - concurrent create with same ID
 */

import type { Conflict, Operation } from '@/types/collaboration';
import { loggers } from '@/lib/logger';

const log = loggers.canvas;

/**
 * Result of an automatic merge attempt.
 */
export type AutoMergeResult =
  | { merged: true; operation: Operation }
  | { merged: false };

/**
 * Attempt to automatically resolve a conflict without user interaction.
 *
 * @param conflict - The conflict received from the server.
 * @returns An AutoMergeResult indicating whether the merge succeeded, and
 *   the resulting operation to resubmit if it did.
 */
export function tryAutoMerge(conflict: Conflict): AutoMergeResult {
  const { type, localOperation, remoteOperation } = conflict;

  // Guard: both operations must be present for any merge attempt.
  if (!localOperation || !remoteOperation) {
    return { merged: false };
  }

  switch (type) {
    case 'position':
      return autoMergePosition(localOperation, remoteOperation);

    case 'content':
      return autoMergeContent(localOperation, remoteOperation);

    case 'delete':
      // Delete vs update — cannot auto-merge safely; needs user decision.
      return { merged: false };

    default:
      return { merged: false };
  }
}

/**
 * Determine whether a conflict requires user interaction.
 * Returns false if tryAutoMerge() would succeed.
 */
export function requiresUserInteraction(conflict: Conflict): boolean {
  // If either operation is missing we can't auto-merge — show dialog.
  if (!conflict.localOperation || !conflict.remoteOperation) return true;

  if (conflict.type === 'delete') return true;

  if (conflict.type === 'position') return false;

  if (conflict.type === 'content') {
    const conflicting = getConflictingFields(
      conflict.localOperation.data,
      conflict.remoteOperation.data,
    );
    return conflicting.length > 0;
  }

  return true;
}

// ============================================================================
// Internal helpers
// ============================================================================

function autoMergePosition(
  localOp: Operation,
  remoteOp: Operation,
): AutoMergeResult {
  // Last write wins by timestamp.
  const winner = localOp.timestamp >= remoteOp.timestamp ? localOp : remoteOp;
  log.debug(
    `[conflict-resolver] position auto-merge: winner=${winner.id} ts=${winner.timestamp}`,
  );
  return { merged: true, operation: winner };
}

function autoMergeContent(
  localOp: Operation,
  remoteOp: Operation,
): AutoMergeResult {
  // 캐스트 대신 isRecord type guard로 narrowing — D narrow 적용.
  const localData = localOp.data;
  const remoteData = remoteOp.data;

  if (!isRecord(localData) || !isRecord(remoteData)) {
    return { merged: false };
  }
  // 이 시점 TS narrowed: localData/remoteData: Record<string, unknown>

  const conflicting = getConflictingFields(localData, remoteData);

  if (conflicting.length > 0) {
    // Fields collide — cannot safely pick a winner without user input.
    return { merged: false };
  }

  // Non-overlapping fields — merge both sets.
  const mergedData: Record<string, unknown> = { ...remoteData, ...localData };
  const mergedOp: Operation = {
    ...localOp,
    data: mergedData,
    timestamp: Math.max(localOp.timestamp, remoteOp.timestamp),
  };

  log.debug(
    `[conflict-resolver] content auto-merge: merged ${Object.keys(mergedData).length} fields`,
  );
  return { merged: true, operation: mergedOp };
}

function getConflictingFields(
  a: unknown,
  b: unknown,
): string[] {
  if (!isRecord(a) || !isRecord(b)) return [];
  const keysA = Object.keys(a);
  return keysA.filter((key) => key in b && !sameValue(a[key], b[key]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isRecord(a) || !isRecord(b)) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
