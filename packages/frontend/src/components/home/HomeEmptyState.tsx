/**
 * HomeEmptyState — 빈 상태 UI (검색 결과 없음 / 폴더/루트 온보딩)
 */

import { Plus, Search, Sparkles, Layout, GitBranch, Workflow, LayoutTemplate, Users, FolderPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@d-sket/design-system';

export type QuickStartType = 'mindmap' | 'flowchart' | 'browse';

interface HomeEmptyStateProps {
  searchQuery: string;
  folderId: string | null;
  isCreating: boolean;
  workspaceId: string | undefined;
  onCreateBlank: () => void;
  onCreateCanvas: () => void;
  onQuickStart: (type: QuickStartType) => void;
  onCreateFolder: () => void;
}

const quickStartButtonClassName =
  'flex flex-col items-center gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] p-5 text-center backdrop-blur-xl transition-all hover:border-[var(--color-button-selected-border)] hover:shadow-md disabled:opacity-60';

export function HomeEmptyState({
  searchQuery,
  folderId,
  isCreating,
  workspaceId,
  onCreateBlank,
  onCreateCanvas: _onCreateCanvas,
  onQuickStart,
  onCreateFolder,
}: HomeEmptyStateProps) {
  const { t } = useTranslation('home');

  if (searchQuery) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-surface)]">
          <Search className="h-7 w-7 text-[var(--color-text-tertiary)] opacity-60" />
        </div>
        <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">{t('empty.noResults')}</h3>
        <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t('empty.tryDifferent')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Hero */}
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500/15 to-purple-500/15">
          <Sparkles className="h-8 w-8 text-primary-500" />
        </div>
        <h2 className="text-2xl font-bold text-[var(--color-text-primary)]">
          {folderId ? t('empty.folderEmpty') : t('empty.readyToStart')}
        </h2>
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
          {folderId ? t('empty.getStarted') : t('empty.chooseStart')}
        </p>
      </div>

      {/* #1042: Quick-start cards — shown in both root and folder views */}
      <div className="mx-auto grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4">
          <button
            onClick={onCreateBlank}
            disabled={isCreating}
            aria-label={t('empty.blankCanvas')}
            className={quickStartButtonClassName}
          >
            <div aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--color-background)]">
              <Plus className="h-5 w-5 text-[var(--color-text-secondary)]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('empty.blankCanvas')}</p>
              <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">{t('empty.blankCanvasDesc')}</p>
            </div>
          </button>

          <button
            onClick={() => onQuickStart('mindmap')}
            aria-label={t('empty.mindmap')}
            className={quickStartButtonClassName}
          >
            <div aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-500/10 dark:bg-purple-500/20">
              <GitBranch className="h-5 w-5 text-purple-500 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('empty.mindmap')}</p>
              <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">{t('empty.mindmapDesc')}</p>
            </div>
          </button>

          <button
            onClick={() => onQuickStart('flowchart')}
            aria-label={t('empty.flowchart')}
            className={quickStartButtonClassName}
          >
            <div aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 dark:bg-blue-500/20">
              <Workflow className="h-5 w-5 text-blue-500 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('empty.flowchart')}</p>
              <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">{t('empty.flowchartDesc')}</p>
            </div>
          </button>

          <button
            onClick={() => onQuickStart('browse')}
            aria-label={t('empty.browseAll')}
            className={quickStartButtonClassName}
          >
            <div aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 dark:bg-amber-500/20">
              <LayoutTemplate className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('empty.browseAll')}</p>
              <p className="mt-0.5 text-[11px] text-[var(--color-text-tertiary)]">{t('empty.browseAllDesc')}</p>
            </div>
          </button>
        </div>

      {/* Folder-level extra CTA */}
      {folderId && workspaceId && (
        <div className="flex justify-center">
          <Button variant="ghost" size="lg" onClick={onCreateFolder} className="gap-2">
            <FolderPlus className="h-4 w-4" />
            {t('actions.newFolder')}
          </Button>
        </div>
      )}

      {/* Feature highlights (root only) */}
      {!folderId && (
        <div className="mx-auto grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-sm p-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/10">
              <Sparkles className="h-4 w-4 text-purple-500" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('welcome.featAI')}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{t('welcome.featAIDesc')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-sm p-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-500/10">
              <Users className="h-4 w-4 text-green-500" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('welcome.featCollab')}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{t('welcome.featCollabDesc')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-panel)] backdrop-blur-xl shadow-sm p-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/10">
              <Layout className="h-4 w-4 text-blue-500" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">{t('welcome.featTemplates')}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{t('welcome.featTemplatesDesc')}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
