/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * CoachMark (#109) — Feature-specific tooltip overlay
 *
 * Shows a targeted tooltip when a user interacts with a feature for the first time.
 * Tracks dismissal in localStorage per feature key.
 */

import { memo, useState, useEffect, useRef, useCallback, useId } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Button } from '@d-sket/design-system';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const LS_PREFIX = 'coachmark_dismissed_';

interface CoachMarkProps {
  /** Unique key for this coach mark (e.g., 'ai-generate-first-use') */
  featureKey: string;
  /** Title text */
  title: string;
  /** Description text */
  description: string;
  /** CSS selector of the target element to point at */
  targetSelector: string;
  /** Preferred placement relative to the target */
  position?: 'top' | 'bottom' | 'left' | 'right';
  /** Delay before showing (ms) */
  delay?: number;
}

export const CoachMark = memo(function CoachMark({
  featureKey,
  title,
  description,
  targetSelector,
  position = 'bottom',
  delay = 500,
}: CoachMarkProps) {
  const { t } = useTranslation('common');
  const [visible, setVisible] = useState(false);
  const anchorRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    // Check if already dismissed
    try {
      if (localStorage.getItem(`${LS_PREFIX}${featureKey}`) === 'true') return;
    } catch { return; }

    const timer = setTimeout(() => {
      const target = Array.from(document.querySelectorAll<HTMLElement>(targetSelector))
        .find(element => element.getClientRects().length > 0);
      if (!target) return;
      anchorRef.current = target;
      setVisible(true);
    }, delay);

    return () => clearTimeout(timer);
  }, [featureKey, targetSelector, delay]);

  const dismiss = useCallback(() => {
    setVisible(false);
    try { localStorage.setItem(`${LS_PREFIX}${featureKey}`, 'true'); } catch { /* storage 접근 실패는 무시 */ }
  }, [featureKey]);

  if (!visible) return null;

  return (
    <Popover.Root open onOpenChange={open => { if (!open) dismiss(); }}>
      <Popover.Anchor virtualRef={anchorRef} />
      <Popover.Portal>
        <Popover.Content
          side={position}
          sideOffset={10}
          collisionPadding={12}
          arrowPadding={12}
          hideWhenDetached
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onOpenAutoFocus={event => event.preventDefault()}
          onCloseAutoFocus={event => {
            event.preventDefault();
            anchorRef.current?.focus({ preventScroll: true });
          }}
          onInteractOutside={event => event.preventDefault()}
          className="z-[200] w-[min(21rem,calc(100vw-1.5rem))] max-w-[var(--radix-popover-content-available-width)] rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] shadow-xl outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
        >
          <div className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id={titleId} className="min-w-0 text-sm font-semibold text-[var(--color-text-primary)]">{title}</h2>
              <Popover.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('close')}
                  className="-mr-2 -my-2 min-h-11 min-w-11 shrink-0 text-[var(--color-text-secondary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Popover.Close>
            </div>
            <p id={descriptionId} className="mt-2 break-keep break-words text-sm leading-relaxed text-[var(--color-text-secondary)]">
              {description}
            </p>
            <div className="mt-4 flex justify-end">
              <Popover.Close asChild>
                <Button type="button" size="sm" className="min-h-11 px-4">{t('confirm')}</Button>
              </Popover.Close>
            </div>
          </div>
          <Popover.Arrow width={14} height={7} className="fill-[var(--color-surface)]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

/** Check if a coach mark has been dismissed */
export function isCoachMarkDismissed(featureKey: string): boolean {
  try { return localStorage.getItem(`${LS_PREFIX}${featureKey}`) === 'true'; } catch { return true; }
}

/** Reset a coach mark (for testing) */
export function resetCoachMark(featureKey: string): void {
  try { localStorage.removeItem(`${LS_PREFIX}${featureKey}`); } catch { /* storage 접근 실패는 무시 */ }
}
