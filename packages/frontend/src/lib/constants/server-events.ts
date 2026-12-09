/**
 * ServerEvents — WebSocket server→client event name constants (#1121)
 *
 * Mirrors packages/backend/src/gateways/dto/canvas-events.dto.ts ServerEvents.
 * Update both files in sync when adding new events.
 */
export const ServerEvents = {
  // Meeting structuring lifecycle
  MEETING_STRUCTURING_STARTED: 'meeting:structuring:started',
  MEETING_STRUCTURING_SKIPPED: 'meeting:structuring:skipped',
  MEETING_STRUCTURING_FAILED:  'meeting:structuring:failed',

  // Audio ingest + STT lifecycle
  MEETING_AUDIO_RECEIVED: 'audio:received',
  MEETING_STT_QUEUED: 'stt:queued',
  MEETING_STT_PROCESSING: 'stt:processing',
  MEETING_STT_EMPTY: 'stt:empty',
  MEETING_STT_FAILED: 'stt:failed',
  MEETING_TRANSCRIPT_FINAL: 'transcript:final',
} as const;
