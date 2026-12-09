import '@/__tests__/i18nForTests';
/**
 * MeetingHistoryPanel Tests — #104
 *
 * 1. 패널 열림/닫힘 동작
 * 2. 로딩 스켈레톤 → 데이터 렌더링
 * 3. 날짜 그룹 섹션 헤더
 * 4. 빈 상태 (회의 없음)
 * 5. API 오류 → 에러 상태
 * 6. 회의 카드 expand/collapse
 * 7. 요약 뱃지 (결정/다음행동/미결)
 * 8. 스냅샷 버튼 disabled 조건
 * 9. MeetingSnapshotDialog 열림 (스냅샷 있는 경우)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { MeetingHistoryItem, MeetingStructuringEvent } from '@/lib/api/meeting';

// ── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockGetHistory, mockGetStructuringRuns, mockDownloadMarkdown, mockSnapshotDialog } = vi.hoisted(() => ({
  mockGetHistory: vi.fn<[string], Promise<MeetingHistoryItem[]>>(),
  mockGetStructuringRuns: vi.fn<[string], Promise<MeetingStructuringEvent[]>>(),
  mockDownloadMarkdown: vi.fn<[MeetingHistoryItem], Promise<void>>(),
  mockSnapshotDialog: vi.fn().mockReturnValue(null),
}));

vi.mock('@/lib/api/meeting', () => ({
  meetingHistoryApi: {
    getHistory: mockGetHistory,
    getStructuringRuns: mockGetStructuringRuns,
    getSnapshot: vi.fn().mockResolvedValue({ nodes: [], edges: [], viewport: {} }),
    getTranscripts: vi.fn().mockResolvedValue([]),
    downloadMarkdown: mockDownloadMarkdown,
  },
}));

vi.mock('../MeetingSnapshotDialog', () => ({
  MeetingSnapshotDialog: mockSnapshotDialog,
}));

import { MeetingHistoryPanel } from '../MeetingHistoryPanel';

// ── Fixtures ─────────────────────────────────────────────────────────────────

const NOW_ISO = new Date().toISOString();

function makeItem(overrides: Partial<MeetingHistoryItem> = {}): MeetingHistoryItem {
  return {
    sessionId: 'sess-1',
    canvasId: 'canvas-1',
    title: '기획 회의',
    status: 'completed',
    language: 'ko',
    startedAt: NOW_ISO,
    endedAt: NOW_ISO,
    durationSeconds: 1800,
    structuringCount: 3,
    transcriptCount: 25,
    creditsUsed: 8,
    summary: {
      decisions: ['디자인 시스템 도입', 'TypeScript 전환'],
      nextActions: ['PRD 작성', 'Figma 컴포넌트 정리'],
      openIssues: ['비용 산정 미결'],
    },
    snapshotVersion: 42,
    ...overrides,
  };
}

function renderPanel(props: Partial<Parameters<typeof MeetingHistoryPanel>[0]> = {}) {
  return render(
    <MeetingHistoryPanel
      canvasId="canvas-1"
      isOpen={true}
      onClose={vi.fn()}
      {...props}
    />,
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MeetingHistoryPanel', () => {
  beforeEach(() => {
    mockGetHistory.mockReset();
    mockGetStructuringRuns.mockReset().mockResolvedValue([]);
    mockDownloadMarkdown.mockReset();
    mockSnapshotDialog.mockClear();
  });

  // ── Visibility ───────────────────────────────────────────────────────────

  it('isOpen=false → 패널 렌더링 없음', () => {
    mockGetHistory.mockResolvedValue([]);
    render(
      <MeetingHistoryPanel canvasId="c1" isOpen={false} onClose={vi.fn()} />,
    );
    expect(screen.queryByTestId('meeting-history-panel')).toBeNull();
  });

  it('isOpen=true → 패널 표시', () => {
    mockGetHistory.mockResolvedValue([]);
    renderPanel();
    expect(screen.getByTestId('meeting-history-panel')).toBeTruthy();
  });

  it('닫기 버튼 클릭 → onClose 호출', async () => {
    mockGetHistory.mockResolvedValue([]);
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByRole('button', { name: '패널 닫기' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('백드롭 클릭 → onClose 호출', async () => {
    mockGetHistory.mockResolvedValue([]);
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByTestId('history-backdrop'));
    expect(onClose).toHaveBeenCalled();
  });

  // ── Loading / Error ──────────────────────────────────────────────────────

  it('데이터 로드 중 스켈레톤 표시', () => {
    // Never resolves → stays in loading state
    mockGetHistory.mockReturnValue(new Promise(() => {}));
    renderPanel();
    expect(screen.getByLabelText('회의 히스토리 로딩 중')).toBeTruthy();
  });

  it('API 오류 → 에러 상태 메시지', async () => {
    mockGetHistory.mockRejectedValue(new Error('network error'));
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('목록을 불러올 수 없습니다.')).toBeTruthy();
    });
  });

  it('에러 상태에서 다시 시도 버튼 클릭 → getHistory 재호출', async () => {
    mockGetHistory.mockRejectedValueOnce(new Error('fail'));
    mockGetHistory.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => screen.getByText('다시 시도'));
    fireEvent.click(screen.getByText('다시 시도'));
    await waitFor(() => expect(mockGetHistory).toHaveBeenCalledTimes(2));
  });

  // ── Empty state ──────────────────────────────────────────────────────────

  it('빈 배열 → 빈 상태 메시지', async () => {
    mockGetHistory.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('아직 진행된 회의가 없습니다.')).toBeTruthy();
    });
  });

  // ── Meeting card ─────────────────────────────────────────────────────────

  it('회의 타이틀 렌더링', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('기획 회의')).toBeTruthy());
  });

  it('회의 지속시간 표시 (30분)', async () => {
    mockGetHistory.mockResolvedValue([makeItem({ durationSeconds: 1800 })]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('30분')).toBeTruthy());
  });

  it('결정 사항 뱃지 표시', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText(/결정 2/)).toBeTruthy());
  });

  it('다음행동 뱃지 표시', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText(/다음행동 2/)).toBeTruthy());
  });

  it('미결 사항 뱃지 표시', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText(/미결 1/)).toBeTruthy());
  });

  it('중단된 회의 → 중단됨 뱃지', async () => {
    mockGetHistory.mockResolvedValue([makeItem({ status: 'aborted' })]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('중단됨')).toBeTruthy());
  });

  // ── Card expand / collapse ───────────────────────────────────────────────

  it('loads saved runs when the card opens and supports older count-only records', async () => {
    mockGetHistory.mockResolvedValue([makeItem({ structuringCount: 0 })]);
    mockGetStructuringRuns.mockResolvedValue([
      {
        id: 'saved-run',
        sessionId: 'sess-1',
        runIndex: 0,
        canvasVersion: 7,
        createdAt: new Date(Date.parse(NOW_ISO) + 90_000).toISOString(),
        result: {
          additions: [{ id: 'node-1', type: 'node' }, { id: 'node-2', type: 'node' }, { id: 'edge-1', type: 'edge' }],
          modifications: [{ id: 'node-3' }],
          removals: ['old-node'],
        },
      },
      { id: 'legacy-summary', offsetMs: 165_000, addedNodeCount: 3 },
    ]);
    renderPanel();
    const button = await screen.findByRole('button', { name: /회의 기획 회의 상세 보기/ });
    expect(mockGetStructuringRuns).not.toHaveBeenCalled();
    fireEvent.click(button);

    expect(await screen.findByText('구조화 이벤트')).toBeInTheDocument();
    expect(mockGetStructuringRuns).toHaveBeenCalledOnce();
    expect(mockGetStructuringRuns).toHaveBeenCalledWith('sess-1');
    expect(screen.getByText('01:30')).toBeInTheDocument();
    expect(screen.getByText('+2노드 수정 1개 삭제 1개')).toBeInTheDocument();
    expect(screen.getByText('02:45')).toBeInTheDocument();
    expect(screen.getByText('+3노드')).toBeInTheDocument();
  });

  it('카드 클릭 → 결정 사항 상세 표시', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    fireEvent.click(screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ }));
    expect(screen.getByText('디자인 시스템 도입')).toBeTruthy();
    expect(screen.getByText('PRD 작성')).toBeTruthy();
  });

  it('카드 두 번 클릭 → 상세 닫힘', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    const btn = screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ });
    fireEvent.click(btn); // expand
    fireEvent.click(btn); // collapse
    expect(screen.queryByText('디자인 시스템 도입')).toBeNull();
  });

  // ── Snapshot button ──────────────────────────────────────────────────────

  it('snapshotVersion 있음 → 스냅샷 버튼 활성화', async () => {
    mockGetHistory.mockResolvedValue([makeItem({ snapshotVersion: 42 })]);
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    fireEvent.click(screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ }));
    const btn = screen.getByRole('button', { name: '스냅샷 보기' });
    expect(btn.hasAttribute('disabled')).toBe(false);
  });

  it('snapshotVersion null → 스냅샷 버튼 비활성화', async () => {
    mockGetHistory.mockResolvedValue([makeItem({ snapshotVersion: null })]);
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    fireEvent.click(screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ }));
    const btn = screen.getByRole('button', { name: '스냅샷 보기' });
    expect(btn.hasAttribute('disabled')).toBe(true);
  });

  it('스냅샷 버튼 클릭 → MeetingSnapshotDialog 표시', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    fireEvent.click(screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ }));
    fireEvent.click(screen.getByRole('button', { name: '스냅샷 보기' }));
    expect(mockSnapshotDialog).toHaveBeenCalled();
    const passedItem = mockSnapshotDialog.mock.calls[0][0].item as MeetingHistoryItem;
    expect(passedItem.sessionId).toBe('sess-1');
  });

  it('Markdown export 버튼 클릭 → 회의록 다운로드 호출', async () => {
    const item = makeItem();
    mockGetHistory.mockResolvedValue([item]);
    mockDownloadMarkdown.mockResolvedValue();
    renderPanel();
    await waitFor(() => screen.getByText('기획 회의'));
    fireEvent.click(screen.getByRole('button', { name: /회의 기획 회의 상세 보기/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Markdown 다운로드' }));
    await waitFor(() => expect(mockDownloadMarkdown).toHaveBeenCalledWith(item));
  });

  // ── Date grouping ────────────────────────────────────────────────────────

  it('오늘 날짜 회의 → "오늘" 섹션 헤더', async () => {
    mockGetHistory.mockResolvedValue([makeItem()]);
    renderPanel();
    await waitFor(() => expect(screen.getByText('오늘')).toBeTruthy());
  });

  it('두 날짜 → 두 개의 날짜 섹션 헤더', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    mockGetHistory.mockResolvedValue([
      makeItem({ sessionId: 's1', startedAt: NOW_ISO }),
      makeItem({ sessionId: 's2', startedAt: yesterday, title: '어제 회의' }),
    ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByText('오늘')).toBeTruthy();
      expect(screen.getByText('어제')).toBeTruthy();
    });
  });

  // ── Refresh ──────────────────────────────────────────────────────────────

  it('새로고침 버튼 클릭 → getHistory 재호출', async () => {
    mockGetHistory.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => screen.getByLabelText('새로고침'));
    fireEvent.click(screen.getByLabelText('새로고침'));
    expect(mockGetHistory).toHaveBeenCalledTimes(2);
  });
});
