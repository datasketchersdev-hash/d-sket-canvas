import { getAccessToken } from '@/lib/api/client';
import { API_BASE_URL } from '@/lib/api/constants';
import {
  isMeetingAudioLimit, isMeetingAudioQueueFull, MeetingAudioLimitError, MeetingAudioQueueBusyError,
  MeetingAudioRecorder, type MeetingAudioChunk,
} from './meeting-audio-recorder';

/** Sends the same independently playable recording files through the REST endpoint. */
export class WhisperSTTProvider extends MeetingAudioRecorder {
  constructor(chunkSeconds = 5) {
    super(chunkSeconds);
  }

  protected async upload({ blob, sessionId, ...chunk }: MeetingAudioChunk): Promise<void> {
    const extension = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'mp4' : 'webm';
    const form = new FormData();
    form.append('audio', blob, `chunk-${chunk.clientCapturedAt}.${extension}`);
    for (const [key, value] of Object.entries(chunk)) form.append(key, String(value));
    form.append('voiceChunkSeq', String(chunk.chunkSeq));
    form.append('mimeType', blob.type || 'audio/webm');
    form.append('providerHint', 'whisper-rest');
    form.append('chunkHash', `${chunk.sourceId}:${chunk.chunkSeq}`);

    const token = getAccessToken();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/meeting/${sessionId}/audio`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`음성 업로드 실패 (HTTP ${response.status})`);
      const result = await response.json() as { status: string; reason?: string };
      if (result.status !== 'queued' && result.status !== 'skipped' && result.reason !== 'duplicate_chunk') {
        if (isMeetingAudioLimit(result.reason)) throw new MeetingAudioLimitError(result.reason);
        if (isMeetingAudioQueueFull(result.reason)) throw new MeetingAudioQueueBusyError(result.reason);
        throw new Error('음성 업로드가 거절되었습니다.');
      }
    } finally {
      clearTimeout(timeout);
    }
  }
}
