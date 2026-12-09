import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCanvasStore } from '@/store/canvasStore';
import { useMeetingStore } from '@/store/meetingStore';
import { buildDecisionTreeStatus, useMeetingPanelVM } from '../useMeetingPanelVM';
import { useMeetingPanelControls } from '../useMeetingStateVM';
import { roleClasses } from '../useTextNode';

describe('meeting decision-tree UX helpers', () => {
  it('opens and collapses the mobile meeting panel through the view model', () => {
    const initial = useMeetingStore.getState().isPanelOpen;
    const { result, unmount } = renderHook(useMeetingPanelControls);
    try {
      act(() => result.current.togglePanel());
      expect(result.current.isPanelOpen).toBe(!initial);
      act(() => result.current.togglePanel());
      expect(result.current.isPanelOpen).toBe(initial);
    } finally {
      unmount();
      useMeetingStore.setState({ isPanelOpen: initial });
    }
  });

  it('builds the live meeting status strip from decision-tree canvas nodes', () => {
    const status = buildDecisionTreeStatus([
      { data: { type: 'text', diagramRole: 'agenda', label: '릴리즈 범위' } },
      { data: { type: 'text', diagramRole: 'issue', label: '모바일 QA' } },
      { data: { type: 'text', diagramRole: 'issue', label: '완료된 논점', status: 'resolved' } },
      { data: { type: 'text', diagramRole: 'decision', label: 'MVP 우선' } },
      { data: { type: 'text', diagramRole: 'action', label: 'QA 일정 공유' } },
      { data: { type: 'text', diagramRole: 'agenda', label: '배포 준비' } },
    ]);

    expect(status).toEqual({
      currentAgenda: '배포 준비',
      openIssueCount: 1,
      decisionCount: 1,
      actionCount: 1,
    });
  });

  it('has distinct role styling for meeting decision-tree nodes', () => {
    expect(roleClasses.decision).toContain('emerald');
    expect(roleClasses.action).toContain('blue');
    expect(roleClasses.risk).toContain('rose');
    expect(roleClasses['parking-lot']).toContain('dashed');
    expect(roleClasses.agenda).toContain('sky');
    expect(roleClasses.issue).toContain('indigo');
  });

  it('reuses decision-tree status on a timer tick and updates it when nodes change', () => {
    const { nodes } = useCanvasStore.getState();
    const { elapsedSeconds } = useMeetingStore.getState();
    const { result, unmount } = renderHook(useMeetingPanelVM);
    const initialStatus = result.current.decisionTreeStatus;

    try {
      act(() => useMeetingStore.setState({ elapsedSeconds: elapsedSeconds + 1 }));
      expect(result.current.elapsedSeconds).toBe(elapsedSeconds + 1);
      expect(result.current.decisionTreeStatus).toBe(initialStatus);

      act(() => useCanvasStore.setState({
        nodes: [...nodes, {
          id: 'test-decision',
          type: 'text',
          position: { x: 0, y: 0 },
          data: { type: 'text', diagramRole: 'decision', label: '배포 범위 확정' },
        }],
      }));
      expect(result.current.decisionTreeStatus.decisionCount).toBe(initialStatus.decisionCount + 1);
    } finally {
      unmount();
      useCanvasStore.setState({ nodes });
      useMeetingStore.setState({ elapsedSeconds });
    }
  });
});
