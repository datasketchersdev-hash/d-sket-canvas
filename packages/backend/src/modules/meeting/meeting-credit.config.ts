/**
 * Meeting credit consumption configuration
 *
 * sessionStart      — one-time cost when a session moves to ACTIVE
 * sttPerMinute      — per-minute cost for STT transcription
 * structuringPerCall — cost per AI structuring call on a transcript segment
 * summary           — one-time cost to generate session summary
 */
export const MEETING_CREDIT_CONFIG = {
  sessionStart: 5,
  sttPerMinute: 1,
  structuringPerCall: 3,
  summary: 5,
  /** #952: AI relation extraction from full transcript */
  relationExtraction: 8,
} as const;
