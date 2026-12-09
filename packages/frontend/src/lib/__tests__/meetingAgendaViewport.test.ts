import { getViewportForBounds } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { meetingAgendaMobilePadding } from '../meetingAgendaLayout';

describe('mobile meeting agenda viewport', () => {
  it('fits the agenda in the gap between the toolbar and an expanded transcript', () => {
    const canvas = { top: 56, bottom: 852 };
    const toolbar = { top: 64, bottom: 112 };
    const sheet = { top: 372, bottom: 852 };
    const bounds = { x: 20, y: 40, width: 548, height: 410 };
    const padding = meetingAgendaMobilePadding(canvas, toolbar, sheet);
    const { y, zoom } = getViewportForBounds(bounds, 393, canvas.bottom - canvas.top, 0.1, 1, padding);

    expect(canvas.top + y + bounds.y * zoom).toBeGreaterThanOrEqual(toolbar.bottom);
    expect(canvas.top + y + (bounds.y + bounds.height) * zoom).toBeLessThanOrEqual(sheet.top);
  });

  it('reduces the bottom inset when the sheet is collapsed', () => {
    const canvas = { top: 56, bottom: 852 };
    const toolbar = { top: 64, bottom: 112 };
    expect(meetingAgendaMobilePadding(canvas, toolbar, { top: 726, bottom: 776 })).toEqual({
      top: '68px', bottom: '138px', left: '12px', right: '12px',
    });
  });

  it('leaves space for a card on an unusually short viewport', () => {
    expect(meetingAgendaMobilePadding({ top: 56, bottom: 180 }, { top: 64, bottom: 104 }, {
      top: 100, bottom: 180,
    })).toEqual({ top: '60px', bottom: '16px', left: '12px', right: '12px' });
  });
});
