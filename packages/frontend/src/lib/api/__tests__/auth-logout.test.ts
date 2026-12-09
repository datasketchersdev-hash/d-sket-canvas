import { afterEach, describe, expect, it, vi } from 'vitest';
import { logout } from '../auth';
import { clearTokens, getAccessToken, getRefreshToken, setAccessToken, setRefreshToken } from '../client';

describe('logout', () => {
  afterEach(() => {
    clearTokens();
    vi.restoreAllMocks();
  });

  it.each([null, 'refresh-token'])('notifies the server with refresh token %s', async refreshToken => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    setAccessToken('access-token');
    if (refreshToken) setRefreshToken(refreshToken);

    await logout();

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0]!;
    expect(String(url)).toMatch(/\/auth\/logout$/);
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer access-token');
    expect(JSON.parse(String(options?.body))).toEqual(refreshToken ? { refreshToken } : {});
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
});
