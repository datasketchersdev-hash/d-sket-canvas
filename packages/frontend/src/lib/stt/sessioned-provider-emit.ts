/**
 * configureSessionedProviderEmit — 백엔드 스트리밍 STT 등 sessionId/emit 주입이 필요한
 * provider의 boundary를 설정한다.
 *
 * provider는 임의 event 이름/payload로 WS emit을 요청하지만, 우리 emit은 타입드
 * (`ClientToServerEvents` keyof) 시그니처를 가진다. 이 어댑터가 양쪽 시그니처를
 * 잇고 trace 로그까지 통합 처리한다.
 *
 * useMeetingSession에서 분리됨 (#1314 / EPIC #1312 B-3).
 */

import type { STTProvider } from '@/lib/stt';
import type { SessionedSttProvider } from '@/lib/stt/provider-lifecycle';
import type { UseWebSocketReturn } from '@/hooks/useWebSocket';
import type { Socket } from 'socket.io-client';
import { loggers } from '@/lib/logger';
import {
  isMeetingAudioLimit, isMeetingAudioQueueFull, MeetingAudioLimitError, MeetingAudioQueueBusyError,
} from './meeting-audio-recorder';

const log = loggers.meeting;

/**
 * DEV 빌드는 항상 trace, prod 빌드는 localStorage `D_SKET_STT_TRACE=1` 시에만.
 * useMeetingSession에서 이전 로직 그대로 옮김.
 */
const shouldTraceSttEmit = () => {
  if (import.meta.env.DEV) {
    return true;
  }
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  return window.localStorage.getItem('D_SKET_STT_TRACE') === '1';
};

export interface ConfigureSessionedProviderEmitOptions {
  provider: STTProvider;
  /** 회의 sessionId. null이면 no-op */
  sid: string | null;
  /** useMeetingSession이 보관 중인 emit 함수 ref */
  emitWsRef: { current: UseWebSocketReturn['emit'] | null };
  socketRef?: { current: Socket | null };
}

export function emitMeetingWithAck(socket: Socket | null, event: string, data: unknown): Promise<boolean> {
  if (!socket?.connected) return Promise.resolve(false);
  return new Promise((resolve, reject) => {
    socket.timeout(8_000).emit(event, data, (error: Error | null, ack?: { success?: boolean; error?: string }) => {
      if (!error && event === 'meeting:audio-stream' && ack?.success === false) {
        if (isMeetingAudioLimit(ack.error)) {
          reject(new MeetingAudioLimitError(ack.error));
          return;
        }
        if (isMeetingAudioQueueFull(ack.error)) {
          reject(new MeetingAudioQueueBusyError(ack.error));
          return;
        }
      }
      resolve(!error && ack?.success === true);
    });
  });
}

/**
 * provider.setSessionId / provider.setEmit를 wire up. 호출 후 provider는
 * sessionId를 알게 되고 backend에 audio-stream / meeting:join을 보낼 수 있다.
 */
export function configureSessionedProviderEmit({
  provider,
  sid,
  emitWsRef,
  socketRef,
}: ConfigureSessionedProviderEmitOptions): void {
  if (!sid) return;
  const sessioned = provider as SessionedSttProvider;
  sessioned.setSessionId?.(sid);
  sessioned.setEmit?.((event, data) => {
    if (socketRef) return emitMeetingWithAck(socketRef.current, event, data);
    const emitter = emitWsRef.current;
    if (!emitter) {
      log.warn('[Meeting] emit missing for event', event);
      return false;
    }
    const startedAt = Date.now();
    let emitted = true;
    try {
      // STT provider boundary: provider는 임의 event/data를 전달.
      // 타입드 emitWs의 event 키를 키 리터럴 유니온으로 좁혀 호출한다.
      emitted = (emitter as (event: string, data: unknown) => boolean)(event, data);
    } catch (err) {
      log.warn('[Meeting] emit exception', event, err);
      emitted = false;
    }
    if (shouldTraceSttEmit() && (event === 'meeting:audio-stream' || event === 'meeting:join')) {
      const safePayload = (data && typeof data === 'object' ? data : null) as Record<string, unknown> | null;
      const tracePayload = {
        event,
        emitted,
        sid: (safePayload?.sessionId as string) ?? sid ?? null,
        chunkSeq: safePayload?.chunkSeq,
        audioBytes: typeof safePayload?.audio === 'string' ? safePayload.audio.length : undefined,
        mimeType: safePayload?.mimeType as string | undefined,
        latencyMs: Date.now() - startedAt,
      };
      if (!emitted) {
        console.warn('[Meeting] meeting event emit returned false', tracePayload);
        log.warn('[Meeting] meeting event emit returned false', tracePayload);
      }
      if (event === 'meeting:audio-stream') {
        console.debug('[Meeting] meeting:audio-stream emit proxy result', tracePayload);
        log.debug('[Meeting] meeting:audio-stream emit proxy result', tracePayload);
      } else {
        console.info('[Meeting] meeting:join emit proxy result', tracePayload);
        log.info('[Meeting] meeting:join emit proxy result', tracePayload);
      }
    }
    return emitted;
  });
}
