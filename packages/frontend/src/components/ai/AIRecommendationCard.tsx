/**
 * AIRecommendationCard — AI-GEN-001 2-pass 추천 결과 표시 카드
 * AIGenerateInline에서 추출 (#1036)
 */

import { memo } from 'react';
import { Sparkles } from 'lucide-react';
import type { Language, RecommendTypeResponse } from '@/types/ai';

interface AIRecommendationCardProps {
  recommendation: RecommendTypeResponse;
  language?: Language;
}

export const AIRecommendationCard = memo(function AIRecommendationCard({
  recommendation,
  language = 'en',
}: AIRecommendationCardProps) {
  return (
    <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 px-3 py-2.5 space-y-2">
      <div className="flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
          {language === 'ko' ? 'AI 추천 결과' : 'AI Recommendation'}
        </p>
      </div>
      <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
        {recommendation.reasoning}
      </p>
      <p className="text-xs text-[var(--color-text-tertiary)]">
        {language === 'ko'
          ? '다른 유형을 선택하거나 추천 타입으로 생성하세요.'
          : 'You may select a different type or proceed with the recommendation.'}
      </p>
    </div>
  );
});
