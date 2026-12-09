import i18n from '@/__tests__/i18nForTests';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRef } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { BetaStatus } from '@/types/beta';
import { captureBetaCouponFromLocation, clearPendingBetaCoupon, getPendingBetaCoupon } from '@/lib/betaCoupon';
import { BetaHomePanel } from '@/components/home/BetaHomePanel';

const { account, requests, track, hasGuestCanvas } = vi.hoisted(() => ({
  account: { user: { id: 'test-account' } as { id: string } | null, isAuthenticated: true },
  requests: { status: vi.fn(), redeemCoupon: vi.fn(), submitSurvey: vi.fn(), welcomeCanvas: vi.fn() },
  track: vi.fn(),
  hasGuestCanvas: vi.fn(),
}));

vi.mock('@/store/authStore', () => ({
  useUser: () => account.user,
  useAuthStore: { getState: () => account },
}));

vi.mock('@/lib/api/beta', () => ({ betaApi: requests }));

vi.mock('@/lib/analytics', () => ({ trackFunnelEvent: track }));
vi.mock('@/lib/guestCanvasStore', () => ({ hasGuestCanvas }));

const standard: BetaStatus = {
  enabled: true,
  kind: 'standard',
  totalSeconds: 3600,
  remainingSeconds: 3000,
  expiresAt: '2027-01-05T10:00:00.000Z',
  couponRedeemed: false,
  surveyStatus: 'pending',
};

const surveyOnly: BetaStatus = {
  ...standard,
  enabled: false,
  kind: null,
  totalSeconds: 0,
  remainingSeconds: 0,
  expiresAt: null,
};

function MeetingRoute() {
  const location = useLocation();
  return <output>{location.state?.openBetaMeeting === true ? 'meeting-intent' : 'ordinary-canvas'}</output>;
}

function TestHome({ allowSurveyAutoOpen }: { allowSurveyAutoOpen: boolean }) {
  const homeHeading = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h1 ref={homeHeading} tabIndex={-1}>홈</h1>
      <BetaHomePanel allowSurveyAutoOpen={allowSurveyAutoOpen} homeFocusRef={homeHeading} />
    </>
  );
}

function renderPanel(allowSurveyAutoOpen = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<TestHome allowSurveyAutoOpen={allowSurveyAutoOpen} />} />
          <Route path="/canvas/:canvasId" element={<MeetingRoute />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function surveyText(key: string) {
  return i18n.t(`beta.survey.${key}`, { ns: 'home' });
}

async function openSurvey() {
  fireEvent.click(await screen.findByRole('button', { name: surveyText('open') }));
  return within(await screen.findByRole('dialog'));
}

beforeEach(() => {
  account.user = { id: 'test-account' };
  account.isAuthenticated = true;
  requests.status.mockReset().mockResolvedValue(standard);
  requests.redeemCoupon.mockReset();
  requests.submitSurvey.mockReset();
  requests.welcomeCanvas.mockReset();
  hasGuestCanvas.mockReset().mockResolvedValue(false);
  window.sessionStorage.clear();
});

afterEach(() => {
  clearPendingBetaCoupon();
  window.history.replaceState(null, '', '/');
});

describe('Home free beta', () => {
  it('offers the optional survey entry independently of time balances, coupons, and beta meeting access', async () => {
    requests.status.mockResolvedValue(surveyOnly);
    window.history.replaceState(null, '', '/?coupon=launch-26');
    captureBetaCouponFromLocation();
    renderPanel();

    expect(await screen.findByRole('button', { name: surveyText('open') })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: surveyText('title') })).toBeInTheDocument();
    expect(screen.queryByText('무료 베타')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('쿠폰 코드')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '회의 열기' })).not.toBeInTheDocument();
    expect(requests.redeemCoupon).not.toHaveBeenCalled();
    expect(requests.welcomeCanvas).not.toHaveBeenCalled();
    expect((await openSurvey()).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  });

  it('auto-opens an eligible standalone survey and restores focus to Home after final submit', async () => {
    requests.status.mockResolvedValue(surveyOnly);
    requests.submitSurvey.mockResolvedValue({ ...surveyOnly, surveyStatus: 'answered' });
    renderPanel(true);
    const homeHeading = screen.getByRole('heading', { name: '홈' });

    const wizard = within(await screen.findByRole('dialog'));
    fireEvent.click(wizard.getByRole('radio', { name: surveyText('questions.role.options.engineering') }));
    fireEvent.click(wizard.getByRole('button', { name: surveyText('next') }));
    for (const step of [2, 3, 4, 5]) {
      expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(step));
      fireEvent.click(wizard.getByRole('button', { name: surveyText('skipQuestion') }));
    }
    fireEvent.click(wizard.getByRole('button', { name: surveyText('submit') }));

    await waitFor(() => expect(homeHeading).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: surveyText('open') })).not.toBeInTheDocument();
    expect(requests.submitSurvey).toHaveBeenCalledTimes(1);
    expect(requests.submitSurvey).toHaveBeenCalledWith({ skipped: false, answers: { role: 'engineering' } });
  });

  it('applies a captured link only after loading an eligible authenticated account', async () => {
    window.history.replaceState(null, '', '/?coupon=launch-26');
    captureBetaCouponFromLocation();
    requests.redeemCoupon.mockResolvedValue({
      ...standard, kind: 'coupon', totalSeconds: 36000, remainingSeconds: 36000, couponRedeemed: true,
    });

    renderPanel();

    expect(await screen.findByText('600분 중 600분 남음')).toBeInTheDocument();
    expect(requests.redeemCoupon).toHaveBeenCalledTimes(1);
    expect(requests.redeemCoupon).toHaveBeenCalledWith('LAUNCH-26');
    expect(getPendingBetaCoupon()).toBeUndefined();
    expect(track).toHaveBeenCalledWith('coupon_claimed');
    expect(screen.getByRole('button', { name: surveyText('open') })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not read status or send a pending code while signed out', () => {
    account.user = null;
    account.isAuthenticated = false;
    window.history.replaceState(null, '', '/?coupon=launch-26');
    captureBetaCouponFromLocation();

    renderPanel();

    expect(requests.status).not.toHaveBeenCalled();
    expect(requests.redeemCoupon).not.toHaveBeenCalled();
    expect(getPendingBetaCoupon()).toBe('LAUNCH-26');
  });

  it('shows one question at a time, preserves prior answers, and sends a partial response only at final submit', async () => {
    requests.submitSurvey.mockResolvedValue({ ...standard, surveyStatus: 'answered' });
    renderPanel();

    const wizard = await openSurvey();
    const engineering = surveyText('questions.role.options.engineering');
    const project = surveyText('questions.meetingType.options.project');
    expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(wizard.getAllByRole('radio')).toHaveLength(6);
    expect(wizard.queryByRole('radio', { name: project })).not.toBeInTheDocument();
    fireEvent.click(wizard.getByRole('radio', { name: engineering }));
    fireEvent.click(wizard.getByRole('button', { name: surveyText('next') }));

    expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    expect(wizard.queryByRole('radio', { name: engineering })).not.toBeInTheDocument();
    fireEvent.click(wizard.getByRole('radio', { name: project }));
    fireEvent.click(wizard.getByRole('button', { name: surveyText('back') }));

    expect(wizard.getByRole('radio', { name: engineering })).toBeChecked();
    fireEvent.click(wizard.getByRole('button', { name: surveyText('next') }));
    expect(wizard.getByRole('radio', { name: project })).toBeChecked();
    fireEvent.click(wizard.getByRole('button', { name: surveyText('next') }));

    for (const step of [3, 4, 5]) {
      expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(step));
      fireEvent.click(wizard.getByRole('button', { name: surveyText('skipQuestion') }));
    }
    expect(wizard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '6');
    expect(requests.submitSurvey).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    fireEvent.click(wizard.getByRole('button', { name: surveyText('submit') }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests.submitSurvey).toHaveBeenCalledTimes(1);
    expect(requests.submitSurvey).toHaveBeenCalledWith({ skipped: false, answers: { role: 'engineering', meetingType: 'project' } });
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('survey_submitted');
  });

  it('persists whole-survey Skip with no answers or submission event and leaves the meeting CTA available', async () => {
    const skipped = { ...standard, surveyStatus: 'skipped' } as const;
    requests.submitSurvey.mockResolvedValue(skipped);
    requests.welcomeCanvas.mockResolvedValue({ canvasId: 'welcome-id', workspaceId: 'workspace-id' });
    const { unmount } = renderPanel();

    const wizard = await openSurvey();
    fireEvent.click(wizard.getByRole('radio', { name: surveyText('questions.role.options.engineering') }));
    fireEvent.click(wizard.getByRole('button', { name: surveyText('skip') }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: surveyText('open') })).not.toBeInTheDocument();
    expect(requests.submitSurvey).toHaveBeenCalledTimes(1);
    expect(requests.submitSurvey).toHaveBeenCalledWith({ skipped: true });
    expect(track).not.toHaveBeenCalled();

    unmount();
    requests.status.mockResolvedValue(skipped);
    renderPanel(true);

    fireEvent.click(await screen.findByRole('button', { name: '회의 열기' }));
    expect(await screen.findByText('meeting-intent')).toBeInTheDocument();
    expect(requests.welcomeCanvas).toHaveBeenCalledTimes(1);
    expect(hasGuestCanvas).not.toHaveBeenCalled();
  });

  it('closes without submitting, retains in-page selections on explicit reopen, and auto-opens only once per session', async () => {
    const { unmount } = renderPanel(true);
    const wizard = within(await screen.findByRole('dialog'));
    const engineering = surveyText('questions.role.options.engineering');
    fireEvent.click(wizard.getByRole('radio', { name: engineering }));
    fireEvent.click(wizard.getByRole('button', { name: surveyText('close') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(requests.submitSurvey).not.toHaveBeenCalled();
    const reopenedWizard = await openSurvey();
    expect(reopenedWizard.getByRole('radio', { name: engineering })).toBeChecked();
    fireEvent.click(reopenedWizard.getByRole('button', { name: surveyText('close') }));
    unmount();

    renderPanel(true);
    expect(await screen.findByRole('button', { name: surveyText('open') })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hasGuestCanvas).toHaveBeenCalledTimes(1);
    expect(requests.submitSurvey).not.toHaveBeenCalled();
  });

  it('defers survey auto-open when a guest canvas needs to be claimed first', async () => {
    hasGuestCanvas.mockResolvedValue(true);
    renderPanel(true);

    expect(await screen.findByRole('button', { name: surveyText('open') })).toBeInTheDocument();
    await waitFor(() => expect(hasGuestCanvas).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.submitSurvey).not.toHaveBeenCalled();
  });

  it('leaves the survey manually available while automatic presentation is deferred', async () => {
    renderPanel();

    expect(await screen.findByRole('button', { name: surveyText('open') })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hasGuestCanvas).not.toHaveBeenCalled();
  });

  it('announces an expired manual coupon without recording a successful claim', async () => {
    requests.redeemCoupon.mockRejectedValue(new ApiError('Expired coupon', 400, 'BETA_COUPON_EXPIRED'));
    renderPanel();

    fireEvent.change(await screen.findByLabelText('쿠폰 코드'), { target: { value: 'test-26' } });
    fireEvent.click(screen.getByRole('button', { name: '적용' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('사용 기한이 지난 쿠폰입니다.');
    expect(track).not.toHaveBeenCalled();
  });
});
