/**
 * SSE Error Codes (#1128)
 *
 * Structured error codes for SSE error events.
 * Shared between BE (emitter) and FE (consumer).
 */

export enum SseErrorCode {
  /** Canvas not found or deleted */
  CANVAS_NOT_FOUND = 'CANVAS_NOT_FOUND',
  /** User lacks permission to access the canvas */
  PERMISSION_DENIED = 'PERMISSION_DENIED',
  /** Canvas has no nodes — nothing to process */
  CANVAS_EMPTY = 'CANVAS_EMPTY',
  /** User doesn't have enough credits */
  INSUFFICIENT_CREDITS = 'INSUFFICIENT_CREDITS',
  /** LLM or internal generation failure */
  GENERATION_FAILED = 'GENERATION_FAILED',
}
