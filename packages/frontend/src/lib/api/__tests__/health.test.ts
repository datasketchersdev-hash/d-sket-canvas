import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGet = vi.fn();

vi.mock('../client', () => ({
  api: {
    get: mockGet,
  },
}));

describe('checkBackendHealth', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('uses the current backend liveness endpoint', async () => {
    mockGet.mockResolvedValueOnce({});

    const { checkBackendHealth } = await import('../health');
    const healthy = await checkBackendHealth();

    expect(healthy).toBe(true);
    expect(mockGet).toHaveBeenCalledWith(
      '/health/live',
      expect.objectContaining({ skipAuth: true, signal: expect.any(AbortSignal) }),
    );
  });

  it('returns false when the liveness check fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('offline'));

    const { checkBackendHealth } = await import('../health');

    await expect(checkBackendHealth()).resolves.toBe(false);
  });
});
