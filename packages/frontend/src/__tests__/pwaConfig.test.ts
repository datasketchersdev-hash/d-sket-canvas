import { describe, expect, it } from 'vitest';
import { pwaWorkboxConfig } from '../../pwa.config';

describe('PWA Workbox config', () => {
  it('does not runtime-cache API routes used by auth, canvas, and meeting refreshes', () => {
    const patterns = (pwaWorkboxConfig.runtimeCaching ?? []).map((route) => String(route.urlPattern));

    expect(patterns).not.toEqual(expect.arrayContaining([expect.stringMatching(/\/api\//i)]));
    expect(patterns).not.toEqual(expect.arrayContaining([expect.stringMatching(/socket\.io/i)]));
    expect(patterns).not.toEqual(expect.arrayContaining([expect.stringMatching(/api-cache/i)]));
  });

  it('keeps API and websocket requests out of SPA offline navigation fallback', () => {
    const denylist = pwaWorkboxConfig.navigateFallbackDenylist ?? [];

    expect(pwaWorkboxConfig.navigateFallback).toBe('/index.html');
    expect(denylist.some((pattern) => pattern.test('/api/v1/health/live'))).toBe(true);
    expect(denylist.some((pattern) => pattern.test('/socket.io/?EIO=4&transport=polling'))).toBe(true);
  });
});
