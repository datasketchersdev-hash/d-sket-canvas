import '@/__tests__/i18nForTests';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TwoFactorSection } from '../TwoFactorSection';

const mocks = vi.hoisted(() => ({
  state: {
    status: 'loading' as const,
    setupData: null as { secret: string; qrCodeDataUrl: string } | null,
    error: null as string | null,
    verifying: false,
  },
  handleEnable: vi.fn(),
  handleVerify: vi.fn(),
  handleDisable: vi.fn(),
}));

vi.mock('@/hooks/useTwoFactor', () => ({
  useTwoFactor: () => ({
    status: mocks.state.status,
    setupData: mocks.state.setupData,
    error: mocks.state.error,
    verifying: mocks.state.verifying,
    handleEnable: mocks.handleEnable,
    handleVerify: mocks.handleVerify,
    handleDisable: mocks.handleDisable,
    clearError: vi.fn(),
  }),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' '),
}));

vi.mock('lucide-react', () => {
  const Stub = () => <span />;
  return {
    Shield: Stub,
    ShieldCheck: Stub,
    Loader2: Stub,
    Copy: Stub,
    Check: Stub,
  };
});

vi.mock('@d-sket/design-system', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    isLoading,
    ...rest
  }: {
    children: unknown;
    onClick?: () => void;
    disabled?: boolean;
    isLoading?: boolean;
  }) => (
    <button {...rest} onClick={onClick} disabled={disabled || isLoading}>
      {children}
    </button>
  ),
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('TwoFactorSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.status = 'loading';
    mocks.state.setupData = null;
    mocks.state.error = null;
    mocks.state.verifying = false;
    mocks.handleEnable.mockReset();
    mocks.handleVerify.mockResolvedValue(false);
    mocks.handleDisable.mockReset();
  });

  it('renders loading and unavailable states', async () => {
    const { rerender } = render(<TwoFactorSection />);
    mocks.state.status = 'loading';
    expect(screen.getByText('common:loading')).toBeInTheDocument();

    mocks.state.status = 'unavailable';
    rerender(<TwoFactorSection />);
    expect(screen.getByText('security.comingSoon')).toBeInTheDocument();
  });

  it('calls hook handlers when buttons clicked', async () => {
    mocks.state.status = 'disabled';
    render(<TwoFactorSection />);

    fireEvent.click(screen.getByRole('button', { name: 'security.enable' }));
    expect(mocks.handleEnable).toHaveBeenCalled();

    mocks.state.status = 'enabled';
    render(<TwoFactorSection />);
    fireEvent.click(screen.getByRole('button', { name: 'security.disable' }));
    expect(mocks.handleDisable).toHaveBeenCalled();
  });

  it('calls verify with typed code', async () => {
    mocks.state.status = 'setup';
    mocks.state.setupData = {
      secret: 'ABC',
      qrCodeDataUrl: 'data:image/png;base64,abc',
    };
    mocks.handleVerify.mockResolvedValue(true);

    render(<TwoFactorSection />);

    const input = screen.getByLabelText('security.enterCode');
    fireEvent.change(input, { target: { value: '123456' } });
    const button = screen.getByRole('button', { name: 'security.verify' });

    fireEvent.click(button);

    await waitFor(() => {
      expect(mocks.handleVerify).toHaveBeenCalledWith('123456');
    });

    await waitFor(() => {
      expect((input as HTMLInputElement).value).toBe('');
    });
  });
});
