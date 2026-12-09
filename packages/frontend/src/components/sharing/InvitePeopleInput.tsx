/**
 * Invite People Input Component
 * Email input with autocomplete and role selection for inviting users
 */

import { memo, useState, useCallback, useRef, useEffect } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Mail, ChevronDown, Send, Loader2 } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { PlanLimitModal } from '@/components/billing/PlanLimitModal';
import { cn } from '@/lib/utils';
import { useInvitePeopleInputVM } from '@/hooks/mvvm/useInvitePeopleInputVM';
import { toast } from '@/hooks/mvvm/useToastVM';
import type { CanvasRole } from '@/types/permission';
import { CANVAS_ROLE_LABELS, CANVAS_ROLE_DESCRIPTIONS } from '@/types/permission';
import type { UserSuggestion } from '@/hooks/mvvm/useInvitePeopleInputVM';

export interface InvitePeopleInputProps {
  onInvite: (email: string, role: CanvasRole) => Promise<void>;
  placeholder?: string;
}

const roleOptions: CanvasRole[] = ['editor', 'commenter', 'viewer'];

/**
 * Validate email format
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function isPlanTeamMemberLimitError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'PLAN_TEAM_MEMBER_LIMIT'
  );
}

/**
 * Invite people input component
 */
export const InvitePeopleInput = memo(function InvitePeopleInput({
  onInvite,
  placeholder = 'Enter email address to invite',
}: InvitePeopleInputProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CanvasRole>('viewer');
  const [isInviting, setIsInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planLimitOpen, setPlanLimitOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<NodeJS.Timeout>();
  const {
    suggestions,
    isLoadingSuggestions,
    searchUsersByEmail,
    clearSuggestions,
  } = useInvitePeopleInputVM();

  // Search for suggestions when typing
  useEffect(() => {
    if (email.length < 2) {
      clearSuggestions();
      setShowSuggestions(false);
      return;
    }

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(async () => {
      await searchUsersByEmail(email);
      setShowSuggestions(true);
    }, 300);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [email, clearSuggestions, searchUsersByEmail]);

  // Hide dropdown if latest request returns no users
  useEffect(() => {
    if (!isLoadingSuggestions && suggestions.length === 0) {
      setShowSuggestions(false);
    }
  }, [isLoadingSuggestions, suggestions.length]);

  // Close suggestions on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle selecting a suggestion
  const handleSelectSuggestion = useCallback((user: UserSuggestion) => {
    setEmail(user.email);
    setShowSuggestions(false);
    inputRef.current?.focus();
  }, []);

  // Handle invite submission
  const handleInvite = useCallback(async () => {
    if (!email.trim()) {
      setError('Please enter an email address');
      return;
    }

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address');
      return;
    }

    setIsInviting(true);
    setError(null);

    try {
      await onInvite(email, role);
      setEmail('');
      toast.success('Invitation sent');
    } catch (err) {
      if (isPlanTeamMemberLimitError(err)) {
        setPlanLimitOpen(true);
      } else {
        const message = err instanceof Error ? err.message : 'Failed to send invitation';
        setError(message);
        toast.error('Failed to send invitation', message);
      }
    } finally {
      setIsInviting(false);
    }
  }, [email, role, onInvite]);

  // Handle key press
  const handleKeyPress = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !showSuggestions) {
        e.preventDefault();
        handleInvite();
      }
    },
    [handleInvite, showSuggestions]
  );

  return (
    <>
    <div className="space-y-2">
      <div className="flex gap-2">
        {/* Email input */}
        <div className="relative flex-1">
          <Input
            ref={inputRef}
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            onKeyPress={handleKeyPress}
            onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
            placeholder={placeholder}
            leftElement={<Mail className="h-4 w-4" />}
            error={error || undefined}
            disabled={isInviting}
          />

          {/* Suggestions dropdown */}
          {showSuggestions && (
            <div
              ref={suggestionsRef}
              className={cn(
                'absolute left-0 right-0 top-full z-50 mt-1',
                'max-h-60 overflow-y-auto rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] shadow-lg'
              )}
            >
              {isLoadingSuggestions ? (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-tertiary)]" />
                </div>
              ) : (
                suggestions.map((user) => (
                  <button
                    key={user.id}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2 text-left',
                      'hover:bg-[var(--color-hover)] transition-colors'
                    )}
                    onClick={() => handleSelectSuggestion(user)}
                  >
                    <Avatar size="sm">
                      {user.avatar && (
                        <AvatarImage src={user.avatar} alt={user.name} />
                      )}
                      <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                        {user.name}
                      </p>
                      <p className="text-xs text-[var(--color-text-tertiary)] truncate">
                        {user.email}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Role selector */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              className={cn(
                'flex items-center gap-1.5 rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] px-3 py-2 text-sm transition-colors',
                'hover:bg-[var(--color-hover)]'
              )}
              disabled={isInviting}
            >
              {CANVAS_ROLE_LABELS[role]}
              <ChevronDown className="h-4 w-4 text-[var(--color-text-tertiary)]" />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className={cn(
                'z-50 min-w-[180px] rounded-lg border border-[var(--color-border)]',
                'bg-[var(--color-surface)] p-1.5 shadow-lg'
              )}
              sideOffset={4}
              align="end"
            >
              {roleOptions.map((roleOption) => (
                <DropdownMenu.Item
                  key={roleOption}
                  className={cn(
                    'flex flex-col rounded-md px-3 py-2 cursor-pointer transition-colors',
                    'hover:bg-[var(--color-hover)] focus:outline-none focus:bg-[var(--color-hover)]',
                    role === roleOption && 'bg-primary-50 dark:bg-primary-950'
                  )}
                  onSelect={() => setRole(roleOption)}
                >
                  <span className="text-sm font-medium text-[var(--color-text-primary)]">
                    {CANVAS_ROLE_LABELS[roleOption]}
                  </span>
                  <span className="text-xs text-[var(--color-text-tertiary)]">
                    {CANVAS_ROLE_DESCRIPTIONS[roleOption]}
                  </span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Invite button */}
        <Button
          aria-label="Send"
          variant="primary"
          onClick={handleInvite}
          disabled={!email.trim() || isInviting}
          isLoading={isInviting}
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
    <PlanLimitModal
      isOpen={planLimitOpen}
      onClose={() => setPlanLimitOpen(false)}
      limitType="member"
    />
    </>
  );
});

export default InvitePeopleInput;
