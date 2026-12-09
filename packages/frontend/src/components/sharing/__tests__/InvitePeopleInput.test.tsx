import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import InvitePeopleInput from '../InvitePeopleInput';

const mockSearchUsersByEmail = vi.fn();
const mockClearSuggestions = vi.fn();
const mockHookState = {
  suggestions: [
    { id: 'u1', email: 'a@example.com', name: 'Alice' },
    { id: 'u2', email: 'b@example.com', name: 'Bob' },
  ],
  isLoadingSuggestions: false,
  searchUsersByEmail: mockSearchUsersByEmail,
  clearSuggestions: mockClearSuggestions,
};

vi.mock('@/hooks/mvvm/useInvitePeopleInputVM', () => ({
  useInvitePeopleInputVM: () => mockHookState,
}));

vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/components/billing/PlanLimitModal', () => ({
  PlanLimitModal: ({ isOpen, limitType }: { isOpen: boolean; limitType: string }) =>
    isOpen ? <div>planLimit.{limitType}.title</div> : null,
}));

describe('InvitePeopleInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchUsersByEmail.mockResolvedValue(undefined);
    mockHookState.suggestions = [
      { id: 'u1', email: 'a@example.com', name: 'Alice' },
      { id: 'u2', email: 'b@example.com', name: 'Bob' },
    ];
    mockHookState.isLoadingSuggestions = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders invite UI and keeps button disabled without email', () => {
    render(<InvitePeopleInput onInvite={vi.fn()} />);

    const input = screen.getByPlaceholderText('Enter email address to invite');
    const sendButton = screen.getByRole('button', { name: 'Send' });

    expect(input).toBeTruthy();
    expect(sendButton).toBeTruthy();
    expect(sendButton).toBeDisabled();
  });

  it('invokes onInvite on submit', async () => {
    const onInvite = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(<InvitePeopleInput onInvite={onInvite} />);

    const input = screen.getByPlaceholderText('Enter email address to invite');
    await user.clear(input);
    await user.type(input, 'user@example.com');

    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(onInvite).toHaveBeenCalledWith('user@example.com', 'viewer');
    expect(mockSearchUsersByEmail).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('shows suggestions on focus and writes selected suggestion to input', async () => {
    render(<InvitePeopleInput onInvite={vi.fn()} />);
    const input = screen.getByPlaceholderText('Enter email address to invite');
    const user = userEvent.setup();

    await user.click(input);

    expect(screen.getByText('Alice')).toBeTruthy();

    await user.click(screen.getByText('Alice'));

    expect((input as HTMLInputElement).value).toBe('a@example.com');
  });

  it('calls clearSuggestions immediately when email is too short', async () => {
    render(<InvitePeopleInput onInvite={vi.fn()} />);

    const input = screen.getByPlaceholderText('Enter email address to invite');

    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.blur(input);
    fireEvent.focus(input);

    expect(mockSearchUsersByEmail).not.toHaveBeenCalled();
    expect(mockClearSuggestions).toHaveBeenCalled();
  });

  it('debounces suggestion search requests to VM hook', async () => {
    vi.useFakeTimers();

    render(<InvitePeopleInput onInvite={vi.fn()} />);
    const input = screen.getByPlaceholderText('Enter email address to invite');

    fireEvent.change(input, { target: { value: 'ab' } });
    expect(mockSearchUsersByEmail).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(299);
    });
    expect(mockSearchUsersByEmail).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(mockSearchUsersByEmail).toHaveBeenCalledWith('ab');
  });

  it('shows validation error for invalid email format', async () => {
    const onInvite = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(<InvitePeopleInput onInvite={onInvite} />);
    const input = screen.getByPlaceholderText('Enter email address to invite');

    await user.type(input, 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(onInvite).not.toHaveBeenCalled();
    expect(screen.getByText('Please enter a valid email address')).toBeTruthy();
  });

  it('opens plan limit modal when invite API returns plan limit error', async () => {
    const onInvite = vi.fn().mockRejectedValue(
      Object.assign(new Error('member limit reached'), { status: 403, code: 'PLAN_TEAM_MEMBER_LIMIT' }),
    );
    const user = userEvent.setup();

    render(<InvitePeopleInput onInvite={onInvite} />);
    const input = screen.getByPlaceholderText('Enter email address to invite');

    await user.type(input, 'member@example.com');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(onInvite).toHaveBeenCalledWith('member@example.com', 'viewer');
    expect(screen.getByText('planLimit.member.title')).toBeTruthy();
  });
});
