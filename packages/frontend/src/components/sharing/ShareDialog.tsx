/**
 * Share Dialog Component
 * Modal dialog for sharing a canvas with users, teams, and links
 */

import { memo, useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import * as Tabs from '@radix-ui/react-tabs';
import { X, Users, Link2, UsersRound, AlertTriangle, Code2, FileDown } from 'lucide-react';
import { useDraggable, DragHandle } from '@/hooks/useDraggable';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useShareDialogVM } from '@/hooks/mvvm/useShareDialogVM';
import type { CanvasRole } from '@/types/permission';
import { Spinner } from '@/components/common/Loaders';
import { Badge } from '@d-sket/design-system';
import { PeopleTabContent } from './tabs/PeopleTabContent';
import { LinkTabContent } from './tabs/LinkTabContent';
import { TeamsTabContent } from './tabs/TeamsTabContent';
import { EmbedTabContent } from './tabs/EmbedTabContent';

export interface ShareDialogProps {
  canvasId: string;
  canvasName: string;
  isOpen: boolean;
  onClose: () => void;
  currentUserRole?: CanvasRole;
}

type TabValue = 'people' | 'link' | 'teams' | 'embed';

/**
 * Share dialog for managing canvas sharing
 */
export const ShareDialog = memo(function ShareDialog({
  canvasId,
  canvasName,
  isOpen,
  onClose,
  currentUserRole = 'owner',
}: ShareDialogProps) {
  // #986: 드래그 이동
  const { offset, handleProps, setContainerRef } = useDraggable();

  const { t } = useTranslation('common');
  const { t: tCanvas } = useTranslation('canvas');
  const [activeTab, setActiveTab] = useState<TabValue>('people');
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // Scroll lock + focus restoration
  useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current = document.activeElement as HTMLElement;
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
        previouslyFocusedRef.current?.focus();
      };
    }
  }, [isOpen]);

  // 모든 store/액션은 ViewModel에 흡수
  const vm = useShareDialogVM({ isOpen, canvasId, canvasName, currentUserRole });
  const {
    loadError, isInitialLoading, isCreatingLink, isDownloadingHtml,
    permissionsLoading, shareLinksLoading,
    shareLinks, userPermissions, teamPermissions, teamsWithoutAccess, canManagePermissions,
    handleInvite, handleGrantTeamAccess, handlePermissionChange, handlePermissionRemove,
    handleCreateLink, handleUpdateLink, handleDeleteLink, handleDownloadHtml,
  } = vm;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          size="lg"
          showCloseButton={false}
          ref={setContainerRef}
          style={{ transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}
        >
          {/* Header — #986 드래그 핸들 */}
          <DragHandle />
          <div {...handleProps} className="flex items-center justify-between border-b border-[var(--glass-border)] px-6 py-4 cursor-grab active:cursor-grabbing">
            <div>
              <DialogTitle className="text-lg font-semibold text-[var(--color-text-primary)]">
                {tCanvas('share.title', { name: canvasName })}
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm text-[var(--color-text-secondary)]">
                {tCanvas('share.description')}
              </DialogDescription>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label={t('close')}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Tabs */}
          <Tabs.Root
            value={activeTab}
            onValueChange={(value: string) => setActiveTab(value as TabValue)}
            className="flex-1 flex flex-col overflow-hidden"
          >
            <Tabs.List className="flex border-b border-[var(--glass-border)] px-6">
              <Tabs.Trigger
                value="people"
                className={cn(
                  'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'people'
                    ? 'border-[var(--color-button-selected-foreground)] text-[color:var(--color-button-selected-foreground)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                )}
              >
                <Users className="h-4 w-4" />
                {tCanvas('share.tabs.people')}
                {userPermissions.length > 0 && (
                  <Badge className="ml-1">{userPermissions.length}</Badge>
                )}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="link"
                className={cn(
                  'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'link'
                    ? 'border-[var(--color-button-selected-foreground)] text-[color:var(--color-button-selected-foreground)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                )}
              >
                <Link2 className="h-4 w-4" />
                {tCanvas('share.tabs.link')}
                {shareLinks.length > 0 && (
                  <Badge className="ml-1">{shareLinks.length}</Badge>
                )}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="teams"
                className={cn(
                  'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'teams'
                    ? 'border-[var(--color-button-selected-foreground)] text-[color:var(--color-button-selected-foreground)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                )}
              >
                <UsersRound className="h-4 w-4" />
                {tCanvas('share.tabs.teams')}
                {teamPermissions.length > 0 && (
                  <Badge className="ml-1">{teamPermissions.length}</Badge>
                )}
              </Tabs.Trigger>
              <Tabs.Trigger
                value="embed"
                className={cn(
                  'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                  activeTab === 'embed'
                    ? 'border-[var(--color-button-selected-foreground)] text-[color:var(--color-button-selected-foreground)]'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                )}
              >
                <Code2 className="h-4 w-4" />
                {tCanvas('share.tabs.embed')}
              </Tabs.Trigger>
            </Tabs.List>

            {/* Tab content */}
            <div className="flex-1 overflow-y-auto p-6 min-h-[320px] relative">
              {/* Initial loading overlay */}
              {isInitialLoading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/60 backdrop-blur-sm">
                  <Spinner size="lg" />
                </div>
              )}
              {/* Permission load error */}
              {loadError && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--color-error,#ef4444)]/30 bg-[var(--color-error,#ef4444)]/10 px-4 py-3 text-sm text-[var(--color-error,#ef4444)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{loadError}</span>
                </div>
              )}
              {/* People Tab */}
              <Tabs.Content value="people" className="focus:outline-none h-full">
                <PeopleTabContent
                  canManagePermissions={canManagePermissions}
                  userPermissions={userPermissions}
                  permissionsLoading={permissionsLoading}
                  onInvite={handleInvite}
                  onRoleChange={handlePermissionChange}
                  onRemove={handlePermissionRemove}
                />
              </Tabs.Content>

              {/* Link Tab */}
              <Tabs.Content value="link" className="focus:outline-none h-full">
                <LinkTabContent
                  canManagePermissions={canManagePermissions}
                  shareLinks={shareLinks}
                  shareLinksLoading={shareLinksLoading}
                  isCreatingLink={isCreatingLink}
                  canvasId={canvasId}
                  canvasName={canvasName}
                  onCreateLink={handleCreateLink}
                  onUpdate={handleUpdateLink}
                  onDelete={handleDeleteLink}
                />
              </Tabs.Content>

              {/* Teams Tab */}
              <Tabs.Content value="teams" className="focus:outline-none h-full">
                <TeamsTabContent
                  canManagePermissions={canManagePermissions}
                  teamPermissions={teamPermissions}
                  teamsWithoutAccess={teamsWithoutAccess}
                  permissionsLoading={permissionsLoading}
                  onGrantTeamAccess={handleGrantTeamAccess}
                  onRoleChange={handlePermissionChange}
                  onRemove={handlePermissionRemove}
                />
              </Tabs.Content>

              {/* Embed Tab — #912 */}
              <Tabs.Content value="embed" className="focus:outline-none h-full">
                <EmbedTabContent shareLinks={shareLinks} shareLinksLoading={shareLinksLoading} />
              </Tabs.Content>
            </div>
          </Tabs.Root>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-[var(--color-border)] px-6 py-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDownloadHtml}
              isLoading={isDownloadingHtml}
              className="flex items-center gap-1.5 text-[var(--color-text-secondary)]"
            >
              <FileDown className="h-4 w-4" />
              {tCanvas('share.downloadHtml')}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {t('done')}
            </Button>
          </div>
        </DialogContent>
    </Dialog>
  );
});

export default ShareDialog;
