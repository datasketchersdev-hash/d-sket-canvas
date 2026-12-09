/**
 * provider-lifecycle — 회의 STT provider 선택 / fallback / sessionId 정책
 *
 * useMeetingSession에서 분리된 순수 헬퍼 모음 (#1314 / EPIC #1312 B-2).
 * provider 자체 구현은 lib/stt/*-provider.ts에 있고, 본 모듈은 어떤 provider를
 * 어느 순서로 시도할지를 결정한다.
 */

import { getBestProviderType, resetProvider } from '@/lib/stt';
import type { STTProvider, STTProviderType } from '@/lib/stt';
import type { SttConfig } from '@/lib/api/stt-config';
import { loggers } from '@/lib/logger';

const log = loggers.meeting;

/** sessionId / emit 함수 주입을 추가로 지원하는 provider — 백엔드 스트리밍 등 */
export interface SessionedSttProvider extends STTProvider {
  setSessionId?: (sessionId: string) => void;
  setEmit?: (fn: (event: string, data: unknown) => boolean | Promise<boolean>) => void;
}

/**
 * `restFallbackEnabled` flag — 환경에 따라 REST whisper로 떨어질지 결정.
 * 외부 노출용 wrapper로 두는 이유는 fallback 전략(`nextSttProviderKind`)이 이 값에
 * 의존하기 때문에 한 모듈 안에서 일관 처리.
 */
export function isRestFallbackEnabled(sttConfig: SttConfig): boolean {
  return sttConfig.restFallbackEnabled;
}

/**
 * sttConfig를 보고 현재 환경에서 가장 적합한 provider를 생성한다.
 * 우선순위는 lib/stt의 `getBestProviderType` (backend-ws-stream → canvas-stt-ws → whisper → webspeech) 기준.
 */
export function createBestSttProvider(config: SttConfig): STTProvider {
  const type = getBestProviderType(config);
  const summary =
    `[Meeting STT] selected provider type=${type} ` +
    `serverProvider=${config.provider} chunkSeconds=${config.chunkSeconds} ` +
    `restFallbackEnabled=${config.restFallbackEnabled}`;
  console.info(summary);
  log.info(summary);
  return resetProvider(type, config);
}

/** Provider가 회의 sessionId를 받아야만 시작 가능한 종류인지 */
export function needsSessionId(kind: STTProviderType): boolean {
  return kind === 'backend-meeting-audio-stream' || kind === 'whisper';
}

/**
 * 현재 provider가 fail 메시지를 던졌을 때, 다음으로 시도할 provider 종류를 반환.
 * 모든 후보가 소진되면 null. 호출 측은 그 시점에 사용자에게 알리거나 종료.
 */
export function nextSttProviderKind(
  _current: STTProviderType,
  message: string,
  config: SttConfig,
): STTProviderType | null {
  return _current === 'backend-meeting-audio-stream' && isRestFallbackEnabled(config)
    && message === 'BACKEND_AUDIO_STREAM_UNAVAILABLE' ? 'whisper' : null;
}
