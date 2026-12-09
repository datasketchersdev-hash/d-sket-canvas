/**
 * LinkTabContent — ShareDialog Link 탭
 * ShareDialog에서 추출 (#1038)
 */

import { memo } from 'react';
import { Globe, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { Spinner } from '@/components/common/Loaders';
import ShareLinkCard from '../ShareLinkCard';
import type { CanvasRole, ShareLink } from '@/types/permission';

interface LinkTabContentProps {
  canManagePermissions: boolean;
  shareLinks: ShareLink[];
  shareLinksLoading: boolean;
  isCreatingLink: boolean;
  canvasId: string;
  canvasName: string;
  onCreateLink: (role: CanvasRole, options?: { password?: string; expiresAt?: string; maxUses?: number }) => Promise<void>;
  onUpdate?: (linkId: string, data: { isActive?: boolean; expiresAt?: string; maxUses?: number; password?: string }) => Promise<void>;
  onDelete?: (linkId: string) => Promise<void>;
}

export const LinkTabContent = memo(function LinkTabContent({
  canManagePermissions,
  shareLinks,
  shareLinksLoading,
  isCreatingLink,
  canvasId,
  canvasName,
  onCreateLink,
  onUpdate,
  onDelete,
}: LinkTabContentProps) {
  const { t: tCanvas } = useTranslation('canvas');

  return (
    <>
      {canManagePermissions && (
        <div className="mb-6">
          <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
                <Globe className="h-5 w-5 text-primary-500" />
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--color-text-primary)]">
                  {tCanvas('share.createLink')}
                </p>
                <p className="text-xs text-[var(--color-text-tertiary)]">
                  {tCanvas('share.createLinkDesc')}
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onCreateLink('viewer')}
              isLoading={isCreatingLink}
            >
              {tCanvas('share.createLinkButton')}
            </Button>
          </div>
        </div>
      )}

      {shareLinksLoading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner size="lg" />
        </div>
      ) : shareLinks.length === 0 ? (
        <div className="text-center py-8">
          <Lock className="mx-auto h-12 w-12 text-[var(--color-text-tertiary)]" />
          <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
            {tCanvas('share.noShareLinks')}
          </p>
          <p className="mt-1 text-xs text-[var(--color-text-tertiary)]">
            {tCanvas('share.noShareLinksDesc')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shareLinks.map((link) => (
            <ShareLinkCard
              key={link.id}
              link={link}
              canvasId={canvasId}
              canvasName={canvasName}
              onUpdate={canManagePermissions ? onUpdate : undefined}
              onDelete={canManagePermissions ? onDelete : undefined}
            />
          ))}
        </div>
      )}
    </>
  );
});
