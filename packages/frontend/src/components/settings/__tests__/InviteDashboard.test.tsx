import '@/__tests__/i18nForTests';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { InviteDashboard } from '../InviteDashboard';

const mocks = vi.hoisted(() => ({
  invitations: [] as Array<{
    id: string;
    email: string;
    type: 'workspace' | 'team' | 'canvas';
    role: 'owner' | 'admin' | 'member' | 'guest';
    status: 'pending' | 'accepted' | 'declined' | 'expired';
    token: string;
    invitedBy: string;
    createdAt: string;
    expiresAt: string;
  }>,
  loading: true,
  unavailable: false,
  fetchInvitations: vi.fn(),
}));

vi.mock('@/hooks/useInviteDashboard', () => ({
  useInviteDashboard: () => ({
    invitations: mocks.invitations,
    loading: mocks.loading,
    unavailable: mocks.unavailable,
    fetchInvitations: mocks.fetchInvitations,
  }),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(' '),
}));

vi.mock('lucide-react', () => {
  const Stub = () => <span />;
  return {
    Mail: Stub,
    Clock: Stub,
    CheckCircle2: Stub,
    XCircle: Stub,
    RefreshCw: Stub,
    Loader2: Stub,
  };
});

vi.mock('@d-sket/design-system', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    ...rest
  }: {
    children: unknown;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button {...rest} onClick={onClick} disabled={disabled}>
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

describe('InviteDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.invitations = [];
    mocks.loading = false;
    mocks.unavailable = false;
    mocks.fetchInvitations.mockReset();
  });

  it('renders unavailable fallback', () => {
    mocks.unavailable = true;
    render(<InviteDashboard />);

    expect(screen.getByText('invitations.comingSoon')).toBeInTheDocument();
  });

  it('renders loading and list states', async () => {
    mocks.loading = true;
    render(<InviteDashboard />);
    expect(screen.getByText('common:loading')).toBeInTheDocument();

    mocks.loading = false;
    mocks.invitations = [
      {
        id: '1',
        email: 'a@x.com',
        type: 'canvas',
        role: 'member',
        status: 'accepted',
        token: 'token',
        invitedBy: 'user',
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
      },
    ];
    render(<InviteDashboard />);

    expect(await screen.findByText('a@x.com')).toBeInTheDocument();
  });

  it('calls fetchInvitations on refresh button click', async () => {
    render(<InviteDashboard />);

    const button = screen.getByRole('button', { name: 'common:refresh' });
    fireEvent.click(button);

    await waitFor(() => {
      expect(mocks.fetchInvitations).toHaveBeenCalled();
    });
  });
});
