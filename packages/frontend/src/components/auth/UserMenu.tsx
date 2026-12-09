import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { User, Settings, LogOut, ChevronDown, CreditCard, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Avatar, AvatarImage, AvatarFallback, Button, getInitials } from '@d-sket/design-system';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';
import { cn } from '@/lib/utils';
import { subscriptionApi, type Subscription } from '@/lib/api';

interface UserMenuProps {
  className?: string;
  subscription?: Subscription | null;
  onSubscriptionChange?: () => void;
}

/**
 * User menu dropdown component
 *
 * @example
 * ```tsx
 * <UserMenu />
 * ```
 */
export function UserMenu({ className, subscription, onSubscriptionChange }: UserMenuProps) {
  const { t } = useTranslation('auth');
  const { user, logout, isLoading } = useAuthVM();
  const [isStartingTrial, setIsStartingTrial] = useState(false);

  if (!user) {
    return null;
  }

  const handleLogout = async () => {
    await logout();
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className={cn(
            'flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-[var(--color-hover)] focus:outline-none',
            className
          )}
          disabled={isLoading}
          aria-label={`User menu for ${user.name}`}
        >
          <Avatar size="sm">
            {user.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
            <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
          </Avatar>
          <span className="hidden text-sm font-medium md:block">{user.name}</span>
          <ChevronDown className="h-4 w-4 text-[var(--color-text-secondary)]" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="z-50 min-w-[220px] overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl p-1 shadow-lg animate-in fade-in-0 zoom-in-95"
          sideOffset={8}
          align="end"
        >
          {/* User info header */}
          <div className="border-b border-[var(--glass-border)] px-3 py-2">
            <p className="text-sm font-medium text-[var(--color-text-primary)]">
              {user.name}
            </p>
            <p className="text-xs text-[var(--color-text-secondary)]">{user.email}</p>
          </div>

          {/* Menu items */}
          <div className="py-1">
            <DropdownMenu.Item asChild>
              <Link
                to="/settings"
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]"
              >
                <User className="h-4 w-4" />
                <span>{t('userMenu.profile')}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                to="/settings"
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]"
              >
                <Settings className="h-4 w-4" />
                <span>{t('userMenu.settings')}</span>
              </Link>
            </DropdownMenu.Item>

            <DropdownMenu.Item asChild>
              <Link
                to="/billing"
                className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none transition-colors hover:bg-[var(--color-hover)] focus:bg-[var(--color-hover)]"
              >
                <CreditCard className="h-4 w-4" />
                <span>{t('userMenu.billing')}</span>
              </Link>
            </DropdownMenu.Item>
          </div>

          {/* #130: Pro Trial CTA */}
          {subscription && subscription.plan.type === 'free' && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-[var(--glass-border)]" />
              <div className="px-3 py-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={async () => {
                    setIsStartingTrial(true);
                    try {
                      await subscriptionApi.startTrial();
                      onSubscriptionChange?.();
                    } catch {
                      // error handled silently
                    } finally {
                      setIsStartingTrial(false);
                    }
                  }}
                  disabled={isStartingTrial}
                  className="w-full text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isStartingTrial ? t('userMenu.startingTrial') : t('userMenu.proTrialCta')}
                </Button>
              </div>
            </>
          )}

          <DropdownMenu.Separator className="my-1 h-px bg-[var(--color-border)]" />

          {/* Logout */}
          <div className="py-1">
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-error-500 outline-none transition-colors hover:bg-error-50 focus:bg-error-50 dark:hover:bg-error-500/10 dark:focus:bg-error-500/10 dark:text-error-400"
              onClick={handleLogout}
              disabled={isLoading}
            >
              <LogOut className="h-4 w-4" />
              <span>{t('userMenu.signOut')}</span>
            </DropdownMenu.Item>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export default UserMenu;
