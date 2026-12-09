import { describe, expect, it } from 'vitest';

import { buildMeetingSummaryNodes, getMeetingEndDefaultTab } from '../useMeetingEndDialogVM';

describe('buildMeetingSummaryNodes', () => {
  it('creates a Markdown task-list node from next actions', () => {
    const nodes = buildMeetingSummaryNodes(
      { decisions: [], nextActions: ['Draft PRD', 'Book design review'], openIssues: [] },
      { offsetX: 100, offsetY: 50 },
    );

    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      type: 'markdown',
      position: { x: 100, y: 50 },
      data: {
        type: 'markdown',
        diagramRole: 'meeting-next-actions',
        text: '## Next Actions\n\n- [ ] Draft PRD\n- [ ] Book design review',
      },
    });
  });

  it('creates flowchart decision nodes from decisions', () => {
    const nodes = buildMeetingSummaryNodes(
      { decisions: ['Use pgvector', 'Ship Markdown MVP'], nextActions: [], openIssues: [] },
      { offsetX: 320, offsetY: 80 },
    );

    expect(nodes).toHaveLength(2);
    expect(nodes[0]).toMatchObject({
      type: 'flowchart-decision',
      position: { x: 320, y: 80 },
      data: {
        type: 'flowchart-decision',
        text: 'Use pgvector',
        diagramRole: 'meeting-decision',
      },
    });
    expect(nodes[1]?.position).toEqual({ x: 320, y: 210 });
  });
});

describe('getMeetingEndDefaultTab', () => {
  it('opens the summary flow first when the meeting has decisions or actions', () => {
    expect(
      getMeetingEndDefaultTab({
        decisions: ['Ship MVP'],
        nextActions: [],
        openIssues: [],
      }),
    ).toBe('summary');
    expect(
      getMeetingEndDefaultTab({
        decisions: [],
        nextActions: ['Run mobile QA'],
        openIssues: [],
      }),
    ).toBe('summary');
  });

  it('falls back to the diagram tab when no summary content exists', () => {
    expect(getMeetingEndDefaultTab(null)).toBe('diagram');
    expect(
      getMeetingEndDefaultTab({
        decisions: [],
        nextActions: [],
        openIssues: [],
      }),
    ).toBe('diagram');
  });
});
