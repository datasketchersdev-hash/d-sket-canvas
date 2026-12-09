/**
 * HomeSearchIndicator — 검색 결과 인디케이터
 * 검색어 표시 + 초기화 버튼
 */

import { useTranslation } from 'react-i18next';

interface HomeSearchIndicatorProps {
  searchQuery: string;
  onClear: () => void;
}

export function HomeSearchIndicator({ searchQuery, onClear }: HomeSearchIndicatorProps) {
  const { t } = useTranslation('home');

  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="text-sm text-[var(--color-text-secondary)]">
        {t('search.resultsFor', { query: searchQuery })}
      </span>
      <button
        type="button"
        onClick={onClear}
        className="text-xs text-[var(--color-button-selected-foreground)] hover:underline"
      >
        {t('search.clear')}
      </button>
    </div>
  );
}
