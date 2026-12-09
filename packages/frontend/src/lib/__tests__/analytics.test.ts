import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const measurementId = 'G-CANVASQA01';

async function analyticsModule(id = measurementId) {
  vi.stubEnv('VITE_GA_MEASUREMENT_ID', id);
  return import('@/lib/analytics');
}

function analyticsFrame() {
  const frame = document.querySelector<HTMLIFrameElement>('iframe[src="/analytics-frame.html"]');
  if (!frame?.contentWindow) throw new Error('Expected a sandboxed analytics frame');
  return frame;
}

describe('consent-based analytics', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    document.body.replaceChildren();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    document.body.replaceChildren();
  });

  it('stays disabled when no GA4 site is configured, even with stored consent', async () => {
    const analytics = await analyticsModule('');
    analytics.setAnalyticsConsent('granted');
    analytics.trackPageView('/');
    analytics.trackFunnelEvent('first_meeting_started');
    expect(analytics.analyticsAvailable).toBe(false);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('does not create tracking data or load the frame before consent or after declining', async () => {
    const analytics = await analyticsModule();
    analytics.trackPageView('/auth/register?coupon=PRIVATE');
    analytics.trackFunnelEvent('signup_completed');
    expect(document.querySelector('iframe')).toBeNull();
    expect(localStorage.length).toBe(0);
    analytics.setAnalyticsConsent('denied');
    analytics.trackFunnelEvent('coupon_claimed');
    expect(document.querySelector('iframe')).toBeNull();
    expect(localStorage.length).toBe(1);
  });

  it('sends bounded routes and first milestones only in an isolated frame', async () => {
    const analytics = await analyticsModule();
    analytics.setAnalyticsConsent('granted');
    analytics.trackPageView('/canvas/11111111-1111-4111-8111-111111111111?coupon=PRIVATE#notes');
    analytics.trackPageView('/canvas/22222222-2222-4222-8222-222222222222');
    analytics.trackFunnelEvent('signup_completed');
    analytics.trackSignUp('email');
    analytics.trackFunnelEvent('coupon_claimed');
    const frame = analyticsFrame();
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.referrerPolicy).toBe('no-referrer');
    const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
    frame.dispatchEvent(new Event('load'));
    expect(post.mock.calls.map(([message]) => message)).toEqual([
      { kind: 'canvas-analytics:init', measurementId, clientId: expect.stringMatching(/^\d+\.\d+$/) },
      { kind: 'canvas-analytics:event', page: '/canvas', name: 'page_view', params: undefined },
      { kind: 'canvas-analytics:event', page: '/', name: 'signup_completed', params: undefined },
      { kind: 'canvas-analytics:event', page: '/', name: 'coupon_claimed', params: undefined },
    ]);
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
  });

  it('keeps first milestones deduplicated across page loads and stops on withdrawal', async () => {
    const analytics = await analyticsModule();
    analytics.setAnalyticsConsent('granted');
    analytics.trackFunnelEvent('survey_submitted');
    analyticsFrame().remove();
    vi.resetModules();
    const reloaded = await analyticsModule();
    reloaded.trackFunnelEvent('survey_submitted');
    expect(document.querySelector('iframe')).toBeNull();

    reloaded.trackPageView('/privacy');
    const frame = analyticsFrame();
    const post = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
    reloaded.setAnalyticsConsent('denied');
    frame.dispatchEvent(new Event('load'));
    reloaded.trackFunnelEvent('first_diagram_generated');
    expect(post).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
    expect(localStorage.length).toBe(1);
  });
});
