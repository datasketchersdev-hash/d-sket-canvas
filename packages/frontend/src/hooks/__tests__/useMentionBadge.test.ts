/**
 * useMentionBadge Unit Tests — #1257, EPIC #1202 Phase 1
 *
 * 검증 목록:
 * 1. 초기 상태 — tooltipOpen = false
 * 2. hasMentions — mentions 배열 있을 때 true
 * 3. hasMentions — mentionSummary만 있을 때 true
 * 4. hasMentions — 둘 다 없을 때 false
 * 5. handleMouseEnter — hasMentions=true 시 tooltipOpen → true
 * 6. handleMouseEnter — hasMentions=false 시 tooltipOpen 유지 false
 * 7. handleMouseLeave — tooltipOpen → false
 * 8. formatTimestamp — ms → MM:SS 포맷
 */
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { useMentionBadge, formatTimestamp } from '../useMentionBadge';
import type { MentionEntry } from '@/types';

function makeEntry(overrides: Partial<MentionEntry> = {}): MentionEntry {
  return { round: 1, snippet: 'test snippet', timestamp: 0, ...overrides };
}

describe('useMentionBadge', () => {
  it('초기 상태 — tooltipOpen = false', () => {
    const { result } = renderHook(() => useMentionBadge({}));
    expect(result.current.tooltipOpen).toBe(false);
  });

  it('hasMentions — mentions 배열 있을 때 true', () => {
    const { result } = renderHook(() =>
      useMentionBadge({ mentions: [makeEntry()] }),
    );
    expect(result.current.hasMentions).toBe(true);
  });

  it('hasMentions — mentionSummary만 있을 때 true', () => {
    const { result } = renderHook(() =>
      useMentionBadge({ mentionSummary: 'some summary' }),
    );
    expect(result.current.hasMentions).toBe(true);
  });

  it('hasMentions — 둘 다 없을 때 false', () => {
    const { result } = renderHook(() => useMentionBadge({}));
    expect(result.current.hasMentions).toBe(false);
  });

  it('handleMouseEnter — hasMentions=true 시 tooltipOpen → true', () => {
    const { result } = renderHook(() =>
      useMentionBadge({ mentions: [makeEntry()] }),
    );
    act(() => { result.current.handleMouseEnter(); });
    expect(result.current.tooltipOpen).toBe(true);
  });

  it('handleMouseEnter — hasMentions=false 시 tooltipOpen 유지 false', () => {
    const { result } = renderHook(() => useMentionBadge({}));
    act(() => { result.current.handleMouseEnter(); });
    expect(result.current.tooltipOpen).toBe(false);
  });

  it('handleMouseLeave — tooltipOpen → false', () => {
    const { result } = renderHook(() =>
      useMentionBadge({ mentions: [makeEntry()] }),
    );
    act(() => { result.current.handleMouseEnter(); });
    expect(result.current.tooltipOpen).toBe(true);
    act(() => { result.current.handleMouseLeave(); });
    expect(result.current.tooltipOpen).toBe(false);
  });
});

describe('formatTimestamp', () => {
  it('0ms → 00:00', () => expect(formatTimestamp(0)).toBe('00:00'));
  it('61000ms → 01:01', () => expect(formatTimestamp(61_000)).toBe('01:01'));
  it('3599000ms → 59:59', () => expect(formatTimestamp(3_599_000)).toBe('59:59'));
  it('90500ms → 01:30 (floors seconds)', () => expect(formatTimestamp(90_500)).toBe('01:30'));
});
