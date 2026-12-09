/**
 * HomeFolderSection — 폴더 그리드/리스트 섹션
 */

import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import type { Folder } from '@/types';
import { FolderCard } from './FolderCard';
import type { ViewMode } from './types';

interface HomeFolderSectionProps {
  folders: Folder[];
  viewMode: ViewMode;
  onFolderClick: (id: string) => void;
}

export function HomeFolderSection({ folders, viewMode, onFolderClick }: HomeFolderSectionProps) {
  const { t } = useTranslation('home');

  if (folders.length === 0) return null;

  return (
    <section className="mb-6">
      <h2 className="mb-3 text-sm font-medium text-[var(--color-text-secondary)]">
        {t('sections.folders')}
      </h2>
      <div
        className={cn(
          viewMode === 'grid'
            ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'space-y-2',
        )}
      >
        {folders.map((folder) => (
          <FolderCard
            key={folder.id}
            folder={folder}
            onClick={() => onFolderClick(folder.id)}
            viewMode={viewMode}
          />
        ))}
      </div>
    </section>
  );
}
