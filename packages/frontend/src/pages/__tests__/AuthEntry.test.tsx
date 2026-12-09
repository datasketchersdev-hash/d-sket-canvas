import '@/__tests__/i18nForTests';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '../Login';
import Register from '../Register';

const googleOnly = { googleEnabled: true, emailLoginEnabled: false, emailSignupEnabled: false };
const pages = [['login', Login], ['register', Register]] as const;
const fetchCapabilities = vi.mocked(globalThis.fetch);

function capabilityResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderEntry(Page: typeof Login | typeof Register) {
  const queryClient = new QueryClient();
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}><Page /></QueryClientProvider>
    </MemoryRouter>,
  );
}

function expectNoEmailEntry(page: 'login' | 'register') {
  expect(screen.queryByTestId(`${page}-email-input`)).not.toBeInTheDocument();
  expect(screen.queryByTestId(`${page}-password-input`)).not.toBeInTheDocument();
  expect(screen.queryByText('기존 계정으로 이메일 로그인')).not.toBeInTheDocument();
  expect(screen.queryByText('비밀번호를 잊으셨나요?')).not.toBeInTheDocument();
}

describe('public authentication options', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_CANVAS_GOOGLE_OAUTH_ENABLED', 'true');
    fetchCapabilities.mockReset();
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each(pages)('only shows Google on %s after capabilities resolve', async (page, Page) => {
    let respond!: (response: Response) => void;
    fetchCapabilities.mockReturnValueOnce(new Promise((resolve) => { respond = resolve; }));

    renderEntry(Page);

    expect(screen.getByRole('status')).toHaveTextContent('인증 방법을 확인하고 있어요.');
    expect(screen.queryByTestId('login-google-btn')).not.toBeInTheDocument();
    expectNoEmailEntry(page);

    respond(capabilityResponse(googleOnly));

    const googleButton = await screen.findByRole('button', { name: 'Google로 계속하기' });
    expect(googleButton).toBeEnabled();
    expect(googleButton).toHaveClass('bg-[var(--color-button-primary)]');
    expectNoEmailEntry(page);
    expect(fetchCapabilities).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/capabilities$/), expect.any(Object));
  });

  it.each(pages)('requires valid capabilities on %s and recovers on Retry', async (page, Page) => {
    fetchCapabilities
      .mockResolvedValueOnce(capabilityResponse({}, 503))
      .mockResolvedValueOnce(capabilityResponse(googleOnly));

    renderEntry(Page);

    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(screen.getByRole('status')).toHaveTextContent('잠시 후 다시 시도해 주세요.');
    expect(screen.queryByTestId('login-google-btn')).not.toBeInTheDocument();
    expectNoEmailEntry(page);

    fireEvent.click(retry);

    expect(await screen.findByRole('button', { name: 'Google로 계속하기' })).toBeEnabled();
    expectNoEmailEntry(page);
    expect(fetchCapabilities).toHaveBeenCalledTimes(2);
  });

  it('retains email sign-in when an older valid response omits the new switch', async () => {
    fetchCapabilities.mockResolvedValueOnce(capabilityResponse({ googleEnabled: false, emailSignupEnabled: true }));

    renderEntry(Login);

    expect(await screen.findByTestId('login-email-input')).toBeVisible();
    expect(screen.getByTestId('login-password-input')).toBeVisible();
    expect(screen.getByRole('link', { name: '비밀번호를 잊으셨나요?' })).toHaveAttribute('href', '/auth/forgot-password');
  });

  it('keeps the existing email sign-in option alongside Google when enabled', async () => {
    fetchCapabilities.mockResolvedValueOnce(capabilityResponse({ ...googleOnly, emailLoginEnabled: true }));

    renderEntry(Login);

    expect(await screen.findByRole('button', { name: 'Google로 계속하기' })).toBeVisible();
    expect(screen.getByText('기존 계정으로 이메일 로그인')).toBeVisible();
    expect(screen.getByTestId('login-email-input')).toBeInTheDocument();
  });
});
