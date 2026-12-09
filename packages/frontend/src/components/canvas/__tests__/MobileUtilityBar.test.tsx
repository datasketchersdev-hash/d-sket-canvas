import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { expect, it, vi } from 'vitest';
import i18n from '@/lib/i18n';
import { MobileUtilityBar, type MobileUtilityBarProps } from '../MobileUtilityBar';

it('uses one mobile fit button for the meeting agenda and restores canvas fit afterwards', async () => {
  await i18n.changeLanguage('ko');
  const fitMeetingAgenda = vi.fn();
  const props: MobileUtilityBarProps = {
    isGridVisible: true,
    onToggleGrid: vi.fn(),
    isMinimapVisible: false,
    onToggleMinimap: vi.fn(),
    onCommandPalette: vi.fn(),
    onToggleComment: vi.fn(),
    commentActive: false,
  };
  const { rerender } = render(<MobileUtilityBar {...props} onFitMeetingAgenda={fitMeetingAgenda} />, {
    wrapper: ReactFlowProvider,
  });

  const fitButton = screen.getByRole('button', { name: '현재 회의 안건 전체 보기' });
  expect(fitButton.closest('[data-canvas-mobile-toolbar]')).not.toBeNull();
  expect(screen.queryByRole('button', { name: '화면에 맞추기' })).not.toBeInTheDocument();
  fireEvent.click(fitButton);
  expect(fitMeetingAgenda).toHaveBeenCalledOnce();

  rerender(<MobileUtilityBar {...props} />);
  expect(screen.getByRole('button', { name: '화면에 맞추기' })).toBe(fitButton);
  fireEvent.click(fitButton);
  expect(fitMeetingAgenda).toHaveBeenCalledOnce();
});
