/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * DiagramTypeChips — #1192
 *
 * 9가지 다이어그램 타입을 칩(chip) 형태로 표시.
 * 9개 전체를 2행 그리드(5+4)로 표시하고, label은 tooltip/aria-label로만 제공.
 *
 * Props:
 *   recommendedTop3 — AI 추천 상위 3개 타입 (없으면 기본 3개: mindmap/flowchart/architecture)
 *   onSelect        — 칩 선택 콜백
 *   language        — 'ko' | 'en' (기타 → 'en' fallback)
 *   selectedType    — 현재 선택된 타입 (하이라이트)
 *   disabled        — 비활성화
 */

import { memo } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  GitBranch,
  Workflow,
  Network,
  Clock,
  Users,
  ArrowRight,
  Database,
  Layout,
  Settings,
  Sparkles,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useToastVM } from '@/hooks/mvvm/useToastVM';
import type { DiagramType, Language } from '@/types/ai';

// ── 9 타입 정의 (auto 제외) ──────────────────────────────────────────────────

interface ChipType {
  type: DiagramType;
  labelKo: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CHIP_TYPES: ChipType[] = [
  { type: 'mindmap',      labelKo: '마인드맵',    labelEn: 'Mind Map',    icon: GitBranch  },
  { type: 'flowchart',    labelKo: '순서도',      labelEn: 'Flowchart',   icon: Workflow   },
  { type: 'architecture', labelKo: '아키텍처',    labelEn: 'Architecture',icon: Network    },
  { type: 'timeline',     labelKo: '타임라인',    labelEn: 'Timeline',    icon: Clock      },
  { type: 'orgchart',     labelKo: '조직도',      labelEn: 'Org Chart',   icon: Users      },
  { type: 'sequence',     labelKo: '시퀀스',      labelEn: 'Sequence',    icon: ArrowRight },
  { type: 'erd',          labelKo: 'ERD',          labelEn: 'ERD',         icon: Database   },
  { type: 'wireframe',    labelKo: '와이어프레임', labelEn: 'Wireframe',   icon: Layout     },
  { type: 'process',      labelKo: '프로세스',    labelEn: 'Process',     icon: Settings   },
];

const DEFAULT_TOP3: DiagramType[] = ['mindmap', 'flowchart', 'architecture'];

// ── Props ─────────────────────────────────────────────────────────────────────

export interface DiagramTypeChipsProps {
  /** AI 추천 상위 타입 (최대 3개). 없으면 기본 3개 사용 */
  recommendedTop3?: DiagramType[];
  /** 칩 선택 시 호출 */
  onSelect: (type: DiagramType) => void;
  /** 현재 선택된 타입 (하이라이트) */
  selectedType?: DiagramType | null;
  /** 표시 언어 */
  language?: Language;
  /** 비활성화 */
  disabled?: boolean;
  className?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export const DiagramTypeChips = memo(function DiagramTypeChips({
  recommendedTop3,
  onSelect,
  selectedType,
  language = 'en',
  disabled = false,
  className,
}: DiagramTypeChipsProps) {
  const isMobile = useIsMobile();
  const { showInfo } = useToastVM();

  const top3Types = (recommendedTop3 && recommendedTop3.length > 0)
    ? recommendedTop3.slice(0, 3)
    : DEFAULT_TOP3;

  const isKo = language === 'ko';

  // 그리드 레이아웃: 5개 + 4개 두 줄
  const row1 = CHIP_TYPES.slice(0, 5);
  const row2 = CHIP_TYPES.slice(5);

  return (
    <div className={cn('space-y-2', className)}>
      <div className="space-y-1.5">
        <div className="grid grid-cols-5 gap-1.5">
          {row1.map((chip) => (
            <Chip
              key={chip.type}
              chip={chip}
              isSelected={selectedType === chip.type}
              isRecommended={top3Types.includes(chip.type)}
              disabled={disabled}
              isKo={isKo}
              onSelect={onSelect}
              isMobile={isMobile}
              showInfo={showInfo}
            />
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {row2.map((chip) => (
            <Chip
              key={chip.type}
              chip={chip}
              isSelected={selectedType === chip.type}
              isRecommended={top3Types.includes(chip.type)}
              disabled={disabled}
              isKo={isKo}
              onSelect={onSelect}
              isMobile={isMobile}
              showInfo={showInfo}
            />
          ))}
        </div>
      </div>
    </div>
  );
});

export default DiagramTypeChips;

// ── Internal Chip ─────────────────────────────────────────────────────────────

interface ChipProps {
  chip: ChipType;
  isSelected: boolean;
  isRecommended: boolean;
  disabled: boolean;
  isKo: boolean;
  onSelect: (type: DiagramType) => void;
  isMobile: boolean;
  showInfo: (
    title: string,
    message?: string,
    options?: { duration?: number },
  ) => string;
}

function Chip({
  chip,
  isSelected,
  isRecommended,
  disabled,
  isKo,
  onSelect,
  isMobile,
  showInfo,
}: ChipProps) {
  const Icon = chip.icon;
  const label = isKo ? chip.labelKo : chip.labelEn;

  const handleSelect = (): void => {
    onSelect(chip.type);
    if (isMobile) {
      showInfo(label, undefined, { duration: 1000 });
    }
  };

  return (
    <Tooltip.Provider delayDuration={300}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            onClick={handleSelect}
            aria-label={label}
            aria-pressed={isSelected}
            className={cn(
              'relative flex aspect-square min-h-10 items-center justify-center rounded-lg border p-2 transition-all',
              'hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-hover)]',
              'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--color-button-focus)]',
              isSelected
                ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                : isRecommended
                  ? 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)]'
                  : 'border-[var(--color-border)] text-[var(--color-text-secondary)]',
              disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {isRecommended && !isSelected && (
              <Sparkles
                className="absolute right-1 top-1 h-3 w-3 text-blue-500"
                aria-hidden="true"
              />
            )}
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            className="z-tooltip rounded-md bg-[var(--color-tooltip-bg,#111827)] px-2 py-1 text-xs font-medium text-white shadow-md"
          >
            {label}
            <Tooltip.Arrow className="fill-[var(--color-tooltip-bg,#111827)]" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
