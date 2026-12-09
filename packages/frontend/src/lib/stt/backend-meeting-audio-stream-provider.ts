import { MeetingAudioRecorder, type MeetingAudioChunk } from './meeting-audio-recorder';

type EmitAudio = (event: string, payload: unknown) => boolean | Promise<boolean>;

export class BackendMeetingAudioStreamProvider extends MeetingAudioRecorder {
  private emit: EmitAudio | null = null;

  constructor(chunkSeconds = 4) {
    super(Number.isFinite(chunkSeconds) && chunkSeconds > 0 ? Math.max(1, Math.floor(chunkSeconds)) : 4);
  }

  setEmit(emit: EmitAudio): void {
    this.emit = emit;
  }

  override start(language: string): Promise<void> {
    if (!this.emit) {
      this.onError?.(new Error('BACKEND_AUDIO_STREAM_UNAVAILABLE'));
      return Promise.resolve();
    }
    return super.start(language);
  }

  protected async upload({ blob, ...chunk }: MeetingAudioChunk): Promise<void> {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const accepted = await this.emit?.('meeting:audio-stream', {
      ...chunk,
      audio: globalThis.btoa(binary),
      mimeType: blob.type || 'audio/webm',
      providerHint: 'backend-meeting-audio-stream',
      chunkHash: `${chunk.sourceId}:${chunk.chunkSeq}`,
    });
    if (!accepted) throw new Error('음성 전송 확인을 받지 못했습니다.');
  }
}
