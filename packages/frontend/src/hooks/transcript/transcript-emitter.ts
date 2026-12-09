/**
 * transcript-emitter — 회의 transcript 송신 + 큐잉 + 일괄 전송 factory.
 *
 * useMeetingSession의 handleMeetingStart 내부에 있던 3개 closure
 * (sendTranscript / queueTranscript / flushPendingTranscripts)를 module-level
 * factory로 분리. emitWsRef와 mindmapModeRef를 외부에서 주입받아 closure 상태를
 * 명시화한다.
 *
 * EPIC #1314 B-3 step 2.
 */

import type { RefObject } from 'react';
import { meetingApi } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';
import type { UseWebSocketReturn } from '@/hooks/useWebSocket';
import type { PendingTranscript } from './useTranscriptDedup';

const log = loggers.meeting;

export interface TranscriptEmitterDeps {
  /** Typed emit ref — null이면 큐잉 fallback로 보장됨 */
  emitWsRef: RefObject<UseWebSocketReturn['emit'] | null>;
  /** 회의 mindmap 모드 plug — 매 emit마다 ref.current 읽음 */
  mindmapModeRef: RefObject<boolean>;
  /** 세션 ID 도착 전 transcript 보관 큐 ref */
  pendingTranscriptsRef: RefObject<PendingTranscript[]>;
  sendWithAck?: (payload: {
    sessionId: string; transcript: PendingTranscript & { confidence: number }; mindmapMode: boolean;
  }) => Promise<boolean>;
  /** 큐 최대 길이 (가장 오래된 것부터 drop). 기본값 64 */
  queueLimit?: number;
}

export interface TranscriptEmitter {
  /** sessionId 있는 transcript를 WS로 emit. WS 실패 시 REST fallback */
  send: (sid: string, payload: PendingTranscript) => void;
  /** sessionId 없는 transcript를 큐에 적재 (queueLimit 초과 시 oldest drop) */
  queue: (payload: PendingTranscript) => void;
  /** 큐 비우고 sessionId로 전부 송신 */
  flush: (sid: string) => void;
  waitForDelivery: () => Promise<void>;
}

export function createTranscriptEmitter({
  emitWsRef,
  mindmapModeRef,
  pendingTranscriptsRef,
  sendWithAck,
  queueLimit = 64,
}: TranscriptEmitterDeps): TranscriptEmitter {
  type Delivery = { sessionId: string; payload: PendingTranscript; mindmapMode: boolean; inFlight?: Promise<void> };
  const deliveries = new Set<Delivery>();

  const deliver = async (delivery: Delivery): Promise<void> => {
    const { sessionId, payload, mindmapMode } = delivery;
    const wire = { sessionId, transcript: { ...payload, confidence: payload.confidence ?? 1 }, mindmapMode };
    const acknowledged = sendWithAck
      ? await sendWithAck(wire).catch(() => false)
      : emitWsRef.current?.('meeting:transcript', wire);
    if (!acknowledged) {
      const result = await meetingApi.addTranscript(sessionId, { ...payload, mindmapMode });
      if (result?.success === false) throw new Error('전사 저장이 거절되었습니다.');
    }
    deliveries.delete(delivery);
  };

  const attempt = (delivery: Delivery) => {
    delivery.inFlight ??= deliver(delivery).finally(() => { delete delivery.inFlight; });
    return delivery.inFlight;
  };

  const send = (sessionId: string, payload: PendingTranscript) => {
    const delivery = { sessionId, payload, mindmapMode: mindmapModeRef.current ?? false };
    deliveries.add(delivery);
    void attempt(delivery).catch(error => log.error('[Meeting] transcript delivery failed:', error));
  };

  const queue = (payload: PendingTranscript) => {
    const buf = pendingTranscriptsRef.current;
    if (!buf) return;
    if (buf.length >= queueLimit) {
      buf.shift();
    }
    buf.push(payload);
  };

  const flush = (sid: string) => {
    const buf = pendingTranscriptsRef.current;
    if (!buf) return;
    const pending = buf.splice(0, buf.length);
    for (const payload of pending) {
      send(sid, payload);
    }
  };

  const waitForDelivery = async () => {
    while (deliveries.size) await Promise.all([...deliveries].map(attempt));
  };

  return { send, queue, flush, waitForDelivery };
}
