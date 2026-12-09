/**
 * sseClient — 공용 SSE 클라이언트 (#1108)
 *
 * fetch + ReadableStream 기반 SSE 연결 추상화.
 * aiApi.streamProgress 등 SSE 클라이언트 공통 로직 단일화.
 *
 * 특징:
 * - ReadableStream 파싱 (data: 라인, \n\n 구분)
 * - 통합 SSEError 타입 (kind: 'http' | 'network' | 'parse')
 * - AbortController + readerRef 이중 cleanup (#1086 패턴)
 * - lastSeq 쿼리스트링 자동 추가 (재연결 갭 보정, #950 패턴)
 * - parse 오류는 non-fatal (로그 후 skip, 스트림 유지)
 * - HTTP/network 오류만 fatal (onError 호출 후 종료)
 */

import { loggers } from '../logger';

const log = loggers.ai;

// ── Error type ───────────────────────────────────────────────────────────────

/**
 * 통합 SSE 오류 타입.
 * kind: 'http'   — HTTP status 비정상 (stream 종료)
 * kind: 'network' — fetch 자체 실패 (stream 종료)
 * kind: 'parse'  — JSON/스키마 파싱 실패 (해당 메시지만 skip, stream 유지)
 *
 * NOTE: 'parse' 종류는 sseClient 내부에서 로그만 남기고 skip한다.
 *       onError는 HTTP/network 오류(stream-breaking)에만 호출된다.
 */
export interface SSEError {
  kind: 'http' | 'network' | 'parse';
  /** HTTP 상태 코드 (kind='http'일 때만) */
  status?: number;
  message: string;
}

// ── Options / return ─────────────────────────────────────────────────────────

export interface SSEOptions<T = unknown> {
  /** 전체 URL (쿼리스트링 포함). lastSeq는 별도 옵션으로 전달 가능 */
  url: string;
  /**
   * Authorization, Accept 이외의 추가 헤더.
   * Accept: 'text/event-stream'은 자동으로 추가됨.
   */
  headers?: Record<string, string>;
  /** 파싱된 메시지 콜백. parse() 오류 시 호출되지 않음 */
  onMessage: (data: T) => void;
  /**
   * 오류 콜백.
   * kind: 'http' | 'network'만 여기로 온다 (stream-breaking 오류).
   * kind: 'parse'는 내부에서 로그만 남기고 skip.
   */
  onError?: (error: SSEError) => void;
  /** 스트림이 정상 종료(reader done)될 때 호출 */
  onClose?: () => void;
  /**
   * 원시 JSON → T 변환 / 검증.
   * - 반환값이 T로 onMessage에 전달됨.
   * - throw하면 해당 메시지만 skip (non-fatal, 로그 남김, stream 유지).
   * - undefined이면 raw as T 그대로.
   */
  parse?: (raw: unknown) => T;
  /**
   * lastSeq — 재연결 시 ?lastSeq=N 쿼리스트링에 자동 추가.
   * undefined이면 추가 안 함.
   */
  lastSeq?: number;
}

export interface SSEStream {
  close: () => void;
}

// ── connectSSE ───────────────────────────────────────────────────────────────

/**
 * SSE 스트림 연결.
 *
 * @returns SSEStream — close()로 언제든 스트림 중단 가능.
 *
 * @example
 * const stream = connectSSE({
 *   url: `${API_BASE_URL}/ai/generate/${taskId}/stream`,
 *   headers: { Authorization: `Bearer ${token}` },
 *   lastSeq: 5,
 *   parse: (raw) => sseSchema.parse(raw),
 *   onMessage: (data) => handleData(data),
 *   onError: (err) => handleError(err),
 * });
 * // 나중에:
 * stream.close();
 */
export function connectSSE<T = unknown>(options: SSEOptions<T>): SSEStream {
  const { headers, onMessage, onError, onClose, parse, lastSeq } = options;

  const controller = new AbortController();
  // #1086 패턴: reader ref를 명시적으로 추적해 close() 시 cancel 가능
  let readerRef: ReadableStreamDefaultReader<Uint8Array> | null = null;

  // lastSeq 쿼리스트링 자동 추가
  const url =
    lastSeq !== undefined
      ? appendQueryParam(options.url, 'lastSeq', String(lastSeq))
      : options.url;

  (async () => {
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'text/event-stream',
          ...headers,
        },
      });

      if (!response.ok || !response.body) {
        onError?.({
          kind: 'http',
          status: response.status,
          message: `SSE HTTP error ${response.status}`,
        });
        return;
      }

      const reader = response.body.getReader();
      readerRef = reader;
      const decoder = new TextDecoder();
      let buffer = '';

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE 이벤트 블록은 빈 줄(\n\n)으로 구분
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          for (const line of part.split('\n')) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const raw = JSON.parse(jsonStr);
              // parse 옵션이 없으면 raw를 그대로 T로 사용
              const parsed = parse ? parse(raw) : (raw as T);
              onMessage(parsed);
            } catch (err) {
              // parse 오류는 non-fatal: 해당 메시지 skip, stream 유지
              log.error('SSE parse/transform error (skipping message):', err);
            }
          }
        }
      }

      onClose?.();
    } catch (err) {
      // AbortError = close() 에 의한 의도적 종료 — 오류 아님
      if ((err as Error).name === 'AbortError') return;
      log.error('SSE fetch error:', err);
      onError?.({
        kind: 'network',
        message: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      readerRef = null;
    }
  })();

  return {
    close: () => {
      // reader를 먼저 cancel해 stream lock을 해제한 뒤 abort (#1086)
      readerRef?.cancel().catch(() => {});
      controller.abort();
    },
  };
}

// ── URL helper ───────────────────────────────────────────────────────────────

/** 기존 URL에 쿼리 파라미터를 안전하게 추가 */
export function appendQueryParam(url: string, key: string, value: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}
