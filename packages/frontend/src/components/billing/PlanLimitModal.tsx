/**
 * PlanLimitModal (#125)
 *
 * Shown when a Free-plan user hits a resource limit.
 * Supports canvas / member / workspace limit types.
 * CTA → /billing (upgrade to Pro).
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X, Zap, LayoutGrid, Users, Building2, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';

export type PlanLimitType = 'canvas' | 'member' | 'workspace';

export interface PlanLimitModalProps {
  isOpen: boolean;
  onClose: () => void;
  limitType: PlanLimitType;
  /** The hard limit number (shown in description). Omit for unknown. */
  limit?: number;
}

const LIMIT_META: Record<
  PlanLimitType,
  { icon: React.ElementType; color: string; bg: string }
> = {
  canvas:    { icon: LayoutGrid, color: 'text-blue-500',   bg: 'bg-blue-500/10' },
  member:    { icon: Users,      color: 'text-green-500',  bg: 'bg-green-500/10' },
  workspace: { icon: Building2,  color: 'text-purple-500', bg: 'bg-purple-500/10' },
};

const PRO_HIGHLIGHTS = ['unlimitedCanvases', 'unlimitedMembers', 'aiPriority', 'versionHistory'] as const;

export function PlanLimitModal({ isOpen, onClose, limitType, limit }: PlanLimitModalProps) {
  const { t } = useTranslation('common');
  const meta = LIMIT_META[limitType];
  const Icon = meta.icon;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm" showCloseButton={false}>
        <DialogTitle className="sr-only">{t(`planLimit.${limitType}.title`)}</DialogTitle>

        {/* Close */}
        <button
          onClick={onClose}
          className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-[var(--color-text-tertiary)] hover:bg-[var(--color-hover)] transition-colors"
          aria-label={t('close')}
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex flex-col items-center gap-3 bg-gradient-to-b from-[var(--color-surface-2)] to-transparent px-6 pt-8 pb-5 text-center">
          <div className={cn('flex h-14 w-14 items-center justify-center rounded-2xl', meta.bg)}>
            <Icon className={cn('h-7 w-7', meta.color)} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)]">
              {t(`planLimit.${limitType}.title`)}
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)] [word-break:keep-all]">
              {limit !== undefined
                ? t(`planLimit.${limitType}.desc`, { limit })
                : t(`planLimit.${limitType}.descNoLimit`)}
            </p>
          </div>
        </div>

        {/* Pro highlights */}
        <div className="px-6 pb-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-tertiary)]">
            {t('planLimit.proFeatures')}
          </p>
          <ul className="space-y-2">
            {PRO_HIGHLIGHTS.map((key) => (
              <li key={key} className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
                <Check className="h-4 w-4 shrink-0 text-green-500" />
                {t(`planLimit.highlights.${key}`)}
              </li>
            ))}
          </ul>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 border-t border-[var(--color-border)] px-6 py-4">
          <Button asChild className="min-h-[44px] w-full rounded-xl">
            <Link to="/billing" onClick={onClose}>
              <Zap className="h-4 w-4" />
              {t('planLimit.upgrade')}
            </Link>
          </Button>
          <button
            onClick={onClose}
            className="text-sm text-[var(--color-text-tertiary)] hover:text-[var(--color-text-secondary)] transition-colors py-1"
          >
            {t('planLimit.dismiss')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default PlanLimitModal;
