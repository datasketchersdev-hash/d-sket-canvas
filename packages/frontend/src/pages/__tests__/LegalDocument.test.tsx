import i18n from '@/__tests__/i18nForTests';

import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LegalLinks } from '@/components/auth/LegalLinks';
import { SocialLoginButtons } from '@/components/auth/SocialLoginButtons';
import enAuth from '@/locales/en/auth.json';
import LegalDocument from '../LegalDocument';

vi.mock('@/hooks/mvvm/useAuthVM', () => ({
  useAuthVM: () => ({ loginWithGoogle: vi.fn(), isLoading: false }),
}));

beforeEach(() => {
  vi.stubEnv('VITE_CANVAS_TERMS_URL', '');
  vi.stubEnv('VITE_CANVAS_PRIVACY_URL', '');
  vi.stubEnv('VITE_CANVAS_GOOGLE_OAUTH_ENABLED', '');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await i18n.changeLanguage('ko');
});

describe('Canvas beta legal documents', () => {
  it('renders the final Korean terms with a link to the local privacy page', () => {
    render(<MemoryRouter><LegalDocument kind="terms" /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'D-SKET Canvas 이용약관' })).toBeInTheDocument();
    const article = screen.getByRole('article');
    expect(article).toHaveAttribute('lang', 'ko');
    expect(within(article).getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(1);
    expect(within(article).getByRole('link', { name: /개인정보 처리방침/ })).toHaveAttribute('href', '/privacy');
    expect(screen.queryByText('공개 검토용 초안')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '공개 전 확인 사항' })).not.toBeInTheDocument();
  });

  it('renders the final privacy policy tables without review placeholders', () => {
    render(<MemoryRouter><LegalDocument kind="privacy" /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'D-SKET Canvas 개인정보 처리방침' })).toBeInTheDocument();
    expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
    expect(screen.queryByText(/\[확정 필요/)).not.toBeInTheDocument();
  });

  it('keeps approved URL overrides while treating privacy as a notice on signup', () => {
    vi.stubEnv('VITE_CANVAS_TERMS_URL', 'https://example.com/canvas/terms');
    render(<MemoryRouter><LegalLinks signup /><LegalDocument kind="terms" /></MemoryRouter>);

    const termsLink = screen.getByRole('link', { name: '이용약관' });
    expect(termsLink).toHaveAttribute('href', 'https://example.com/canvas/terms');
    const signupNotice = termsLink.closest('p');
    expect(signupNotice).toHaveTextContent('계정을 만들면 이용약관에 동의합니다. 개인정보 처리 안내는 개인정보 처리방침에서 확인할 수 있습니다.');
    expect(screen.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: '문서 열기' })).toHaveAttribute('href', 'https://example.com/canvas/terms');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('notifies visitors using another language about the Korean policy body', async () => {
    i18n.addResourceBundle('en', 'auth', enAuth);
    await i18n.changeLanguage('en');
    render(<MemoryRouter><LegalDocument kind="terms" /></MemoryRouter>);

    expect(screen.getByRole('heading', { name: 'D-SKET Canvas Terms of Service' })).toBeInTheDocument();
    expect(screen.getByText('This document is available in Korean.')).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveAttribute('lang', 'ko');
  });
});

describe('Canvas email-only signup build', () => {
  it('removes Google OAuth and the email separator when disabled', () => {
    vi.stubEnv('VITE_CANVAS_GOOGLE_OAUTH_ENABLED', 'false');
    render(<SocialLoginButtons emailDividerLabel="또는 이메일로 가입하기" />);

    expect(screen.queryByTestId('login-google-btn')).not.toBeInTheDocument();
    expect(screen.queryByText('또는 이메일로 가입하기')).not.toBeInTheDocument();
  });

  it('preserves Google OAuth by default', () => {
    render(<SocialLoginButtons emailDividerLabel="또는 이메일로 가입하기" />);

    expect(screen.getByTestId('login-google-btn')).toBeInTheDocument();
    expect(screen.getByText('또는 이메일로 가입하기')).toBeInTheDocument();
  });
});
