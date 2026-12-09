import '@/__tests__/i18nForTests';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';
import { useTwoFactor } from '../useTwoFactor';

const mockGetTwoFactorStatus = vi.fn();
const mockSetupTwoFactor = vi.fn();
const mockVerifyTwoFactorCode = vi.fn();
const mockDisableTwoFactor = vi.fn();

vi.mock('@/lib/api/auth', () => ({
  getTwoFactorStatus: (...args: unknown[]) => mockGetTwoFactorStatus(...args),
  setupTwoFactor: (...args: unknown[]) => mockSetupTwoFactor(...args),
  verifyTwoFactorCode: (...args: unknown[]) => mockVerifyTwoFactorCode(...args),
  disableTwoFactor: (...args: unknown[]) => mockDisableTwoFactor(...args),
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('useTwoFactor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTwoFactorStatus.mockResolvedValue({ enabled: false });
    mockSetupTwoFactor.mockResolvedValue({
      secret: 'ABC',
      qrCodeDataUrl: 'data:image/png;base64,abc',
    });
    mockVerifyTwoFactorCode.mockResolvedValue(undefined);
    mockDisableTwoFactor.mockResolvedValue(undefined);
  });

  it('loads 2FA status on mount', async () => {
    renderHook(() => useTwoFactor());

    await waitFor(() => {
      expect(mockGetTwoFactorStatus).toHaveBeenCalledTimes(1);
    });
  });

  it('moves status to setup when enable succeeds', async () => {
    const { result } = renderHook(() => useTwoFactor());

    await waitFor(() => expect(result.current.status).toBe('disabled'));

    await act(async () => {
      await result.current.handleEnable();
    });

    expect(mockSetupTwoFactor).toHaveBeenCalled();
    expect(result.current.status).toBe('setup');
    expect(result.current.setupData).toEqual({
      secret: 'ABC',
      qrCodeDataUrl: 'data:image/png;base64,abc',
    });
  });

  it('returns false and keeps verify guard when code length is invalid', async () => {
    const { result } = renderHook(() => useTwoFactor());

    const ok = await result.current.handleVerify('123');
    expect(mockVerifyTwoFactorCode).not.toHaveBeenCalled();
    expect(ok).toBe(false);
  });

  it('moves status to enabled when verification succeeds', async () => {
    const { result } = renderHook(() => useTwoFactor());

    const ok = await result.current.handleVerify('123456');
    expect(mockVerifyTwoFactorCode).toHaveBeenCalledWith('123456');
    expect(ok).toBe(true);
    await waitFor(() => expect(result.current.status).toBe('enabled'));
  });

  it('moves status to disabled when disable succeeds', async () => {
    mockGetTwoFactorStatus.mockResolvedValue({ enabled: true });
    const { result } = renderHook(() => useTwoFactor());

    await waitFor(() => expect(result.current.status).toBe('enabled'));

    await act(async () => {
      await result.current.handleDisable();
    });

    expect(mockDisableTwoFactor).toHaveBeenCalled();
    expect(result.current.status).toBe('disabled');
  });
});
