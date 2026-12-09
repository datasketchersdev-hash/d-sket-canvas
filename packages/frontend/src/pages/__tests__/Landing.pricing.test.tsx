import '@/__tests__/i18nForTests';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { PricingSection } from '../landing/PricingSection';

const plan = {
  id: 'example-plan',
  name: 'Example',
  isActive: true,
  monthlyPriceKrw: 23000,
  yearlyPriceKrw: 240000,
  monthlyCredits: 500,
  features: { maxTeamMembers: 4, maxCanvasesPerWorkspace: 20 },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('recovers from an empty catalog and shows the returned monthly and annual amounts', async () => {
  vi.stubEnv('VITE_APP_ENV', 'production');
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ plans: [], paymentsEnabled: true, betaAccess: null }))
    .mockResolvedValueOnce(Response.json({ plans: [plan], paymentsEnabled: true, betaAccess: null }));

  render(<MemoryRouter><PricingSection /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText(/23,000/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '연간 결제' }));
  expect(screen.getByText(/240,000/)).toBeInTheDocument();
  expect(screen.queryByText(/23,000/)).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('shows the active public beta allowances in place of prices when payments are disabled', async () => {
  vi.stubEnv('VITE_APP_ENV', 'production');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
    plans: [plan], paymentsEnabled: false,
    betaAccess: { standardMinutes: 60, couponMinutes: 600, validityDays: 30 },
  }));

  render(<MemoryRouter><PricingSection /></MemoryRouter>);

  expect(await screen.findByRole('heading', { name: '무료 공개 베타' })).toBeInTheDocument();
  const allowances = screen.getByRole('list', { name: '회의 전사 이용권' });
  expect(within(allowances).getByText('60분')).toBeInTheDocument();
  expect(within(allowances).getByText('최초 부여일부터 30일간 이용할 수 있어요.')).toBeInTheDocument();
  expect(within(allowances).getByText('600분')).toBeInTheDocument();
  expect(within(allowances).getByText('유효한 쿠폰을 등록한 날부터 30일간 이용할 수 있어요.')).toBeInTheDocument();
  expect(screen.getByText(/계정당 한 번.*기본 이용권을 대체/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute('href', '/auth/register');
  expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute('href', '/terms');
  expect(screen.queryByRole('heading', { name: plan.name })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '연간 결제' })).not.toBeInTheDocument();
  expect(screen.queryByText(/유료 플랜은 가입 후 선택/)).not.toBeInTheDocument();
});

it('omits minute and coupon promises when beta access is inactive', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
    plans: [plan], paymentsEnabled: false, betaAccess: null,
  }));

  render(<MemoryRouter><PricingSection /></MemoryRouter>);

  expect(await screen.findByText('회의와 AI 기능의 이용 한도는 로그인 후 확인할 수 있어요.')).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: '회의 전사 이용권' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: plan.name })).not.toBeInTheDocument();
  expect(screen.queryByText(/60분|600분|쿠폰/)).not.toBeInTheDocument();
});

it('waits for explicit payment support before showing production prices', async () => {
  vi.stubEnv('VITE_APP_ENV', 'production');
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ plans: [plan] }))
    .mockResolvedValueOnce(Response.json({ plans: [plan], paymentsEnabled: true, betaAccess: null }));

  render(<MemoryRouter><PricingSection /></MemoryRouter>);

  expect(screen.queryByText(/유료 플랜은 가입 후 선택/)).not.toBeInTheDocument();
  const retry = await screen.findByRole('button', { name: '다시 시도' });
  expect(screen.queryByRole('heading', { name: plan.name })).not.toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByRole('heading', { name: plan.name })).toBeInTheDocument();
});

it('preserves the old plan response in non-production environments', async () => {
  vi.stubEnv('VITE_APP_ENV', 'staging');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ plans: [plan] }));

  render(<MemoryRouter><PricingSection /></MemoryRouter>);

  expect(await screen.findByRole('heading', { name: plan.name })).toBeInTheDocument();
  expect(screen.getByText(/23,000/)).toBeInTheDocument();
});
