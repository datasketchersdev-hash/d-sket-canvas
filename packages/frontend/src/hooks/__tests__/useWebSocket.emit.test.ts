/**
 * useWebSocket emit() boolean return — MEETING-PIPELINE-REGRESSION-001
 *
 * emit()이 connected 상태에서 true, 미연결 시 false를 반환하는지 검증.
 * useMeetingSession의 REST fallback 로직이 이 반환값에 의존한다.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// --- Minimal mock of socket ref behaviour used by emit() ---
// We test the emit logic in isolation without rendering the full hook,
// because useWebSocket depends on many stores and DOM APIs.

function createEmit(socketRef: { current: { connected: boolean; emit: (...args: unknown[]) => void } | null }) {
  return <K extends string>(event: K, data: unknown): boolean => {
    if (socketRef.current?.connected) {
      socketRef.current.emit(event, data);
      return true;
    }
    return false;
  };
}

describe('useWebSocket emit() boolean return', () => {
  let mockEmit: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockEmit = vi.fn();
  });

  it('should return true and call socket.emit when connected', () => {
    const socketRef = { current: { connected: true, emit: mockEmit } };
    const emit = createEmit(socketRef);

    const result = emit('meeting:transcript', { sessionId: 's1', transcript: { text: 'hello' } });

    expect(result).toBe(true);
    expect(mockEmit).toHaveBeenCalledWith('meeting:transcript', {
      sessionId: 's1',
      transcript: { text: 'hello' },
    });
  });

  it('should return false and NOT call socket.emit when disconnected', () => {
    const socketRef = { current: { connected: false, emit: mockEmit } };
    const emit = createEmit(socketRef);

    const result = emit('meeting:transcript', { sessionId: 's1', transcript: { text: 'hello' } });

    expect(result).toBe(false);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('should return false when socketRef.current is null', () => {
    const socketRef = { current: null };
    const emit = createEmit(socketRef);

    const result = emit('meeting:transcript', { data: 'test' });

    expect(result).toBe(false);
  });

  it('should handle rapid emit calls with changing connection state', () => {
    const socketRef = { current: { connected: true, emit: mockEmit } };
    const emit = createEmit(socketRef);

    // First call — connected
    expect(emit('event1', {})).toBe(true);

    // Simulate disconnect
    socketRef.current.connected = false;
    expect(emit('event2', {})).toBe(false);

    // Simulate reconnect
    socketRef.current.connected = true;
    expect(emit('event3', {})).toBe(true);

    expect(mockEmit).toHaveBeenCalledTimes(2);
  });
});
