const CONSENT_KEY = 'canvas.analytics.consent.v1';
const CLIENT_KEY = 'canvas.analytics.client.v1';
const FUNNEL_KEY = 'canvas.analytics.funnel.v1';
const MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim() ?? '';

export type AnalyticsConsent = 'granted' | 'denied';
export type FunnelEvent =
  | 'signup_completed'
  | 'survey_submitted'
  | 'coupon_claimed'
  | 'first_canvas_created'
  | 'first_meeting_started'
  | 'first_diagram_generated';

const funnelEvents = new Set([
  'signup_completed', 'survey_submitted', 'coupon_claimed', 'first_canvas_created',
  'first_meeting_started', 'first_diagram_generated',
]);
const fixedPaths = ['/', '/home', '/auth/login', '/auth/register', '/terms', '/privacy', '/settings', '/billing', '/help'];
const pathGroups = ['/auth/callback', '/canvas', '/share', '/embed', '/invite'];
type EventParams = Record<string, string | number>;

let activeFrame: HTMLIFrameElement | null = null;
let frameLoaded = false;
let pending: object[] = [];
let previousPage: string | undefined;
let consentOverride: AnalyticsConsent | undefined;
const milestones = new Set<string>();

function readPreference(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writePreference(key: string, value?: string): boolean {
  try {
    if (value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    // Tracking can still work for an explicitly consenting visitor in this tab.
    return false;
  }
}

export const analyticsAvailable = /^[Gg]-[A-Za-z0-9]{4,20}$/.test(MEASUREMENT_ID);

export function getAnalyticsConsent(): AnalyticsConsent | undefined {
  const stored = consentOverride ?? readPreference(CONSENT_KEY);
  return stored === 'granted' || stored === 'denied' ? stored : undefined;
}

export function setAnalyticsConsent(consent: AnalyticsConsent): void {
  consentOverride = writePreference(CONSENT_KEY, consent) ? undefined : consent;
  if (consent === 'denied') stopAnalytics();
}

export function stopAnalytics(): void {
  activeFrame?.remove();
  activeFrame = null;
  frameLoaded = false;
  pending = [];
  previousPage = undefined;
  milestones.clear();
  writePreference(CLIENT_KEY);
  writePreference(FUNNEL_KEY);
}

export function sanitizeAnalyticsPath(pathname: string): string {
  const path = pathname.split(/[?#]/, 1)[0];
  return fixedPaths.find(value => value === path)
    ?? pathGroups.find(value => path === value || path?.startsWith(`${value}/`))
    ?? '/other';
}

function analyticsClientId(): string {
  const stored = readPreference(CLIENT_KEY);
  if (stored && /^\d{1,10}\.\d{1,10}$/.test(stored)) return stored;
  const id = crypto.getRandomValues(new Uint32Array(2)).join('.');
  writePreference(CLIENT_KEY, id);
  return id;
}

function analyticsFrame(): HTMLIFrameElement {
  if (activeFrame) return activeFrame;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'D-SKET Canvas analytics';
  frame.referrerPolicy = 'no-referrer';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.src = '/analytics-frame.html';
  frame.addEventListener('load', () => {
    if (activeFrame !== frame || getAnalyticsConsent() !== 'granted') return;
    frameLoaded = true;
    // An opaque sandbox origin requires *. The message contains only the
    // public measurement id, an independent client id and allowlisted events.
    frame.contentWindow?.postMessage({
      kind: 'canvas-analytics:init', measurementId: MEASUREMENT_ID, clientId: analyticsClientId(),
    }, '*');
    for (const message of pending) frame.contentWindow?.postMessage(message, '*');
    pending = [];
  }, { once: true });
  activeFrame = frame;
  document.body.appendChild(frame);
  return frame;
}

function trackEvent(name: string, params?: EventParams, page = sanitizeAnalyticsPath(window.location.pathname)): boolean {
  if (!analyticsAvailable || getAnalyticsConsent() !== 'granted') return false;
  const frame = analyticsFrame();
  const message = { kind: 'canvas-analytics:event', name, page, params };
  if (frameLoaded) frame.contentWindow?.postMessage(message, '*');
  else if (pending.length < 30) pending.push(message);
  else return false;
  return true;
}

export function trackFunnelEvent(event: FunnelEvent): void {
  if (!analyticsAvailable || getAnalyticsConsent() !== 'granted' || !funnelEvents.has(event)) return;
  const page = sanitizeAnalyticsPath(window.location.pathname);
  const report = () => {
    const stored = new Set((readPreference(FUNNEL_KEY) ?? '').split(',').filter(key => funnelEvents.has(key)));
    if (milestones.has(event) || stored.has(event) || !trackEvent(event, undefined, page)) return;
    milestones.add(event);
    stored.add(event);
    writePreference(FUNNEL_KEY, [...stored].join(','));
  };
  // Serialize simultaneous first events from tabs on the same origin.
  if (navigator.locks) void navigator.locks.request(FUNNEL_KEY, report).catch(() => {});
  else report();
}

export function trackPageView(pathname: string): void {
  const page = sanitizeAnalyticsPath(pathname);
  if (page !== previousPage && trackEvent('page_view', undefined, page)) previousPage = page;
}

// Existing app events continue to use bounded categories.
export function trackSignUp(_method: 'email' | 'google' | 'github'): void {
  trackFunnelEvent('signup_completed');
}

export function trackLogin(method: 'email' | 'google' | 'github'): void {
  if (['email', 'google', 'github'].includes(method)) trackEvent('login', { method });
}

export function trackCreateCanvas(source: 'blank' | 'template' | 'sample'): void {
  if (['blank', 'template', 'sample'].includes(source)) trackEvent('create_canvas', { source });
  if (source === 'blank' || source === 'template') trackFunnelEvent('first_canvas_created');
}

export function trackAIGenerate(diagramType: string): void {
  const allowed = ['auto', 'flowchart', 'mindmap', 'decision-tree', 'sequence', 'orgchart', 'er', 'timeline'];
  trackEvent('ai_generate', { diagram_type: allowed.includes(diagramType) ? diagramType : 'other' });
}

export function trackPurchase({ type, amount, currency }: {
  type: 'subscription' | 'credits'; amount: number; currency?: string;
}): void {
  if (['subscription', 'credits'].includes(type) && Number.isFinite(amount) && amount >= 0) {
    trackEvent('purchase', { transaction_type: type, value: amount, currency: currency === 'USD' ? 'USD' : 'KRW' });
  }
}

export function trackExport(format: 'png' | 'svg' | 'pdf' | 'json'): void {
  if (['png', 'svg', 'pdf', 'json'].includes(format)) trackEvent('export_canvas', { format });
}

export function trackShareCreate(role: string): void {
  if (['viewer', 'commenter', 'editor'].includes(role)) trackEvent('create_share_link', { role });
}
