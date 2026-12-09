export type { STTResult, STTProvider } from './stt-provider.interface';
export { BaseSTTProvider } from './base-stt-provider';
export { WebSpeechProvider } from './web-speech-provider';
export { WhisperSTTProvider } from './whisper-provider';
export { BackendMeetingAudioStreamProvider } from './backend-meeting-audio-stream-provider';
export { CanvasSTTWebSocketProvider } from './canvas-stt-ws-provider';
export type { STTProviderType } from './sttProviderRegistry';
export { getProvider, resetProvider, getBestProviderType, destroyAll } from './sttProviderRegistry';
