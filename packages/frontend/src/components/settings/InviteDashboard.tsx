/**
 * InviteDashboard — Invitation status tracking (#1045)
 *
 * Shows invitations grouped by status (Pending/Accepted/Expired).
 * Uses GET /invitations/sent via invitation dashboard hook.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Clock, CheckCircle2, XCircle, RefreshCw, Loader2 } from 'lucide-react';
import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useInviteDashboard } from '@/hooks/useInviteDashboard';
import type { Invitation } from '@/types/permission';

type StatusFilter = 'all' | 'pending' | 'accepted' | 'expired';

const statusIcons = {
  pending: Clock,
  accepted: CheckCircle2,
  declined: XCircle,
  expired: XCircle,
};

const statusColors = {
  pending: 'text-yellow-600 dark:text-yellow-400',
  accepted: 'text-green-600 dark:text-green-400',
  declined: 'text-red-600 dark:text-red-400',
  expired: 'text-gray-500 dark:text-gray-400',
};

export function InviteDashboard() {
  const { t } = useTranslation('settings');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const { invitations, loading, unavailable, fetchInvitations } = useInviteDashboard();

  const filtered = filter === 'all'
    ? invitations
    : invitations.filter((inv) => inv.status === filter);

  const counts = {
    all: invitations.length,
    pending: invitations.filter((i) => i.status === 'pending').length,
    accepted: invitations.filter((i) => i.status === 'accepted').length,
    expired: invitations.filter((i) => i.status === 'expired' || i.status === 'declined').length,
  };

  if (unavailable) {
    return (
      <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-1">
          <Mail className="h-5 w-5 text-[var(--color-text-secondary)]" />
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('invitations.title', 'Invitations')}
          </h2>
        </div>
        <p className="text-sm text-[var(--color-text-tertiary)]">
          {t('invitations.comingSoon', 'Invitation tracking will be available soon.')}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-[var(--color-text-secondary)]" />
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
            {t('invitations.title', 'Invitations')}
          </h2>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={fetchInvitations}
          disabled={loading}
          aria-label={t('common:refresh', 'Refresh')}
        >
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
        </Button>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-1 mb-4 border-b border-[var(--color-border)]">
        {(['all', 'pending', 'accepted', 'expired'] as StatusFilter[]).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={cn(
              'px-3 py-1.5 text-sm font-medium -mb-px border-b-2 transition-colors capitalize',
              filter === s
                ? 'border-[var(--color-button-selected-border)] text-[var(--color-button-selected-foreground)]'
                : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
            )}
          >
            {s} ({counts[s]})
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center gap-2 py-8 justify-center text-[var(--color-text-tertiary)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-sm">{t('common:loading')}</span>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-center text-[var(--color-text-tertiary)] py-8">
          {t('invitations.empty', 'No invitations found.')}
        </p>
      ) : (
        <div className="space-y-2">
          {filtered.map((inv: Invitation) => {
            const Icon = statusIcons[inv.status];
            return (
              <div key={inv.id} className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2.5">
                <Icon className={cn('h-4 w-4 shrink-0', statusColors[inv.status])} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{inv.email}</p>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {inv.type} · {inv.role} · {new Date(inv.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span className={cn('text-xs font-medium capitalize', statusColors[inv.status])}>
                  {inv.status}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
