/**
 * Shared Redis key helpers for meeting structuring pipeline.
 *
 * Centralises key generation to prevent drift between services that
 * read/write the same keys (pipeline, transcript-buffer, context).
 */

/** Transcript buffer segments */
export const bufferKey = (sessionId: string): string => `meeting:buffer:${sessionId}`;

/** Timestamp (ms) of last structuring trigger */
export const lastTriggerKey = (sessionId: string): string => `meeting:lastTrigger:${sessionId}`;

/** Timestamp (ms) of session start */
export const sessionStartKey = (sessionId: string): string => `meeting:sessionStart:${sessionId}`;

/** Mindmap mode flag */
export const mindmapModeKey = (sessionId: string): string => `meeting:mindmapMode:${sessionId}`;

/** Counter of successful structuring runs */
export const structuringRunsKey = (sessionId: string): string =>
  `meeting:structuring-runs:${sessionId}`;

/** JSON array of 1-line reasoning summaries (sliding window) */
export const reasoningHistoryKey = (sessionId: string): string => `meeting:reasoning:${sessionId}`;

/** Previous detected diagram strategy */
export const previousStrategyKey = (sessionId: string): string =>
  `meeting:prev-strategy:${sessionId}`;

/** Distributed lock for structuring pipeline */
export const structuringLockKey = (sessionId: string): string =>
  `meeting:structuring-lock:${sessionId}`;

/** Full structuring context (JSON, TTL 2h) */
export const contextKey = (sessionId: string): string => `meeting:context:${sessionId}`;

/** Working set of recently-active node IDs (Sorted Set, score=timestamp ms) — #1104 */
export const workingSetKey = (sessionId: string): string => `meeting:working-set:${sessionId}`;

/** TTL for all meeting session keys (2 hours) */
export const KEY_TTL_SECONDS = 7_200;
