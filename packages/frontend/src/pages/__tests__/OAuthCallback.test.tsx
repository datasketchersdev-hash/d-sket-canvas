import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/lib/i18n';
import { useOAuthFlow } from '@/hooks/useOAuthFlow';
import OAuthCallback from '../OAuthCallback';

vi.mock('@/hooks/useOAuthFlow', () => ({ useOAuthFlow: vi.fn() }));

describe('Google account completion', () => {
  const finishGoogle = vi.fn();

  beforeEach(async () => {
    finishGoogle.mockReset();
    await i18n.changeLanguage('ko');
  });

  function renderCompletion(mode: 'signup' | 'link') {
    vi.mocked(useOAuthFlow).mockReturnValue({
      isLoading: false, error: null, finishGoogle,
      pendingGoogleAuth: { mode, termsVersion: '2026-12-08' },
      completingGoogleAuth: false, completionError: null,
    });
    render(<MemoryRouter><OAuthCallback /></MemoryRouter>);
  }

  it('requires an explicit terms acceptance before creating a new account', () => {
    renderCompletion('signup');
    const finish = screen.getByRole('button', { name: '계정 만들기' });
    expect(finish).toBeDisabled();
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Canvas 이용약관에 동의합니다.' }));
    fireEvent.click(finish);
    expect(finishGoogle).toHaveBeenCalledOnce();
  });

  it('expects the existing local password when linking a Google profile', () => {
    renderCompletion('link');
    const finish = screen.getByRole('button', { name: '기존 계정에 Google 연결' });
    expect(finish).toBeDisabled();
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'fixture-password' } });
    fireEvent.click(finish);
    expect(finishGoogle).toHaveBeenCalledWith('fixture-password');
  });
});
