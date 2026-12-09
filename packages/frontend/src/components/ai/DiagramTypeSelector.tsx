/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * Diagram Type Selector Component
 * Allows users to select the type of diagram to generate.
 * AI-GEN-001: Auto 옵션 + 2-pass 추천 배지 지원
 */

import {
  GitBranch,
  Network,
  Workflow,
  Clock,
  Users,
  ArrowRight,
  Database,
  Layout,
  Settings,
  Shapes,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import type { DiagramType, Language, RecommendConfidenceLabel } from '@/types/ai';

type LanguageLabels = { en: string; ko: string; ja: string; zh: string; es: string; fr: string; de: string };

interface DiagramTypeOption {
  type: DiagramType;
  icon: LucideIcon;
  labels: LanguageLabels;
  descriptions: LanguageLabels;
}

/** Auto 옵션은 별도로 선두에 위치 */
const autoOption: DiagramTypeOption = {
  type: 'auto',
  icon: Sparkles,
  labels: {
    en: 'Auto (AI)', ko: 'Auto (AI 추천)', ja: 'Auto (AI)', zh: 'Auto (AI推荐)', es: 'Auto (IA)', fr: 'Auto (IA)', de: 'Auto (KI)',
  },
  descriptions: {
    en: 'AI chooses the best type', ko: 'AI가 최적 유형 자동 선택', ja: 'AIが最適タイプを自動選択', zh: 'AI自动选择最佳类型', es: 'IA elige el mejor tipo', fr: "L'IA choisit le meilleur type", de: 'KI wählt den besten Typ',
  },
};

const diagramTypes: DiagramTypeOption[] = [
  {
    type: 'mindmap',
    icon: GitBranch,
    labels: {
      en: 'Mind Map', ko: '마인드맵', ja: 'マインドマップ', zh: '思维导图', es: 'Mapa mental', fr: 'Carte mentale', de: 'Mindmap',
    },
    descriptions: {
      en: 'Brainstorm and organize ideas', ko: '아이디어 브레인스토밍 및 정리', ja: 'アイデアのブレストと整理', zh: '头脑风暴和整理想法', es: 'Lluvia de ideas y organizar', fr: 'Brainstorming et organiser', de: 'Brainstorming und Ideen ordnen',
    },
  },
  {
    type: 'flowchart',
    icon: Workflow,
    labels: {
      en: 'Flowchart', ko: '순서도', ja: 'フローチャート', zh: '流程图', es: 'Diagrama de flujo', fr: 'Organigramme', de: 'Flussdiagramm',
    },
    descriptions: {
      en: 'Process and decision flows', ko: '프로세스 및 의사결정 흐름', ja: 'プロセスと意思決定フロー', zh: '流程和决策流', es: 'Flujos de proceso y decision', fr: 'Flux de processus et decision', de: 'Prozess- und Entscheidungsflusse',
    },
  },
  {
    type: 'architecture',
    icon: Network,
    labels: {
      en: 'Architecture', ko: '아키텍처', ja: 'アーキテクチャ', zh: '架构图', es: 'Arquitectura', fr: 'Architecture', de: 'Architektur',
    },
    descriptions: {
      en: 'System and software architecture', ko: '시스템 및 소프트웨어 구조', ja: 'システムとソフトウェア構成', zh: '系统和软件架构', es: 'Arquitectura de sistema y software', fr: 'Architecture systeme et logiciel', de: 'System- und Softwarearchitektur',
    },
  },
  {
    type: 'timeline',
    icon: Clock,
    labels: {
      en: 'Timeline', ko: '타임라인', ja: 'タイムライン', zh: '时间线', es: 'Cronologia', fr: 'Chronologie', de: 'Zeitachse',
    },
    descriptions: {
      en: 'Project schedules and milestones', ko: '프로젝트 일정 및 마일스톤', ja: 'プロジェクトスケジュール', zh: '项目时间表和里程碑', es: 'Horarios y hitos del proyecto', fr: 'Calendriers et jalons du projet', de: 'Projektzeitplane und Meilensteine',
    },
  },
  {
    type: 'orgchart',
    icon: Users,
    labels: {
      en: 'Org Chart', ko: '조직도', ja: '組織図', zh: '组织图', es: 'Organigrama', fr: 'Organigramme', de: 'Organigramm',
    },
    descriptions: {
      en: 'Organization structure', ko: '조직 구조', ja: '組織構造', zh: '组织结构', es: 'Estructura organizativa', fr: 'Structure organisationnelle', de: 'Organisationsstruktur',
    },
  },
  {
    type: 'sequence',
    icon: ArrowRight,
    labels: {
      en: 'Sequence', ko: '시퀀스', ja: 'シーケンス', zh: '序列图', es: 'Secuencia', fr: 'Sequence', de: 'Sequenz',
    },
    descriptions: {
      en: 'Sequence diagrams and interactions', ko: '시퀀스 다이어그램 및 상호작용', ja: 'シーケンス図とインタラクション', zh: '序列图和交互', es: 'Diagramas de secuencia', fr: 'Diagrammes de sequence', de: 'Sequenzdiagramme',
    },
  },
  {
    type: 'erd',
    icon: Database,
    labels: {
      en: 'ERD', ko: 'ERD', ja: 'ERD', zh: 'ER图', es: 'ERD', fr: 'ERD', de: 'ERD',
    },
    descriptions: {
      en: 'Entity relationship diagrams', ko: '엔티티 관계 다이어그램', ja: 'エンティティ関係図', zh: '实体关系图', es: 'Diagramas de relacion de entidades', fr: 'Diagrammes entite-relation', de: 'Entity-Relationship-Diagramme',
    },
  },
  {
    type: 'wireframe',
    icon: Layout,
    labels: {
      en: 'Wireframe', ko: '와이어프레임', ja: 'ワイヤーフレーム', zh: '线框图', es: 'Wireframe', fr: 'Wireframe', de: 'Wireframe',
    },
    descriptions: {
      en: 'UI/UX wireframes and mockups', ko: 'UI/UX 와이어프레임 및 목업', ja: 'UI/UXワイヤーフレームとモックアップ', zh: 'UI/UX线框图和模型', es: 'Wireframes y maquetas de UI/UX', fr: 'Wireframes et maquettes UI/UX', de: 'UI/UX Wireframes und Mockups',
    },
  },
  {
    type: 'process',
    icon: Settings,
    labels: {
      en: 'Process', ko: '프로세스', ja: 'プロセス', zh: '流程', es: 'Proceso', fr: 'Processus', de: 'Prozess',
    },
    descriptions: {
      en: 'Business process diagrams', ko: '비즈니스 프로세스 다이어그램', ja: 'ビジネスプロセス図', zh: '业务流程图', es: 'Diagramas de proceso de negocio', fr: 'Diagrammes de processus metier', de: 'Geschaftsprozessdiagramme',
    },
  },
  {
    type: 'custom',
    icon: Shapes,
    labels: {
      en: 'Custom', ko: '커스텀', ja: 'カスタム', zh: '自定义', es: 'Personalizado', fr: 'Personnalise', de: 'Benutzerdefiniert',
    },
    descriptions: {
      en: 'Custom diagram type', ko: '커스텀 다이어그램 유형', ja: 'カスタム図タイプ', zh: '自定义图表类型', es: 'Tipo de diagrama personalizado', fr: 'Type de diagramme personnalise', de: 'Benutzerdefinierter Diagrammtyp',
    },
  },
];

/** confidence 값으로부터 라벨 및 배지 스타일 결정 */
function getConfidenceMeta(confidence: number): {
  label: RecommendConfidenceLabel;
  text: { ko: string; en: string };
  badgeClass: string;
} {
  if (confidence >= 0.8) {
    return {
      label: 'strong',
      text: { ko: '강력 추천', en: 'Top Pick' },
      badgeClass: 'bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300',
    };
  } else if (confidence >= 0.6) {
    return {
      label: 'recommend',
      text: { ko: '추천', en: 'Recommended' },
      badgeClass: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
    };
  }
  return {
    label: 'reference',
    text: { ko: '참고', en: 'Suggestion' },
    badgeClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  };
}

interface DiagramTypeSelectorProps {
  value: DiagramType;
  onChange: (type: DiagramType) => void;
  language?: Language;
  disabled?: boolean;
  className?: string;
  /** AI-GEN-001: 2-pass 추천 결과 — 해당 타입에 배지 표시 */
  recommendedType?: DiagramType | null;
  /** AI-GEN-001: 추천 신뢰도 (0~1) */
  recommendedConfidence?: number;
}

/**
 * DiagramTypeSelector - Select diagram type for AI generation
 * AI-GEN-001: Auto 옵션 첫 번째 + 2-pass 추천 배지
 */
export default function DiagramTypeSelector({
  value,
  onChange,
  language = 'en',
  disabled = false,
  className,
  recommendedType,
  recommendedConfidence,
}: DiagramTypeSelectorProps) {
  const lang = (language === 'ko' || language === 'en') ? language : 'en';
  const allOptions: DiagramTypeOption[] = [autoOption, ...diagramTypes];

  return (
    <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-3 lg:[grid-template-columns:repeat(auto-fill,minmax(90px,1fr))]', className)}>
      {allOptions.map((option) => {
        const Icon = option.icon;
        const isSelected = value === option.type;
        const isAuto = option.type === 'auto';
        const isRecommended = recommendedType === option.type && option.type !== 'auto';
        const confidenceMeta = isRecommended && recommendedConfidence !== undefined
          ? getConfidenceMeta(recommendedConfidence)
          : null;

        return (
          <button
            key={option.type}
            type="button"
            onClick={() => onChange(option.type)}
            disabled={disabled}
            className={cn(
              'relative flex flex-col items-center gap-2 rounded-lg border-2 p-3 transition-all duration-200',
              'hover:border-primary-300 hover:bg-[var(--color-hover)]',
              'focus:outline-none',
              isAuto && !isSelected
                ? 'border-dashed border-primary-300 bg-gradient-to-br from-primary-50 to-accent-50 dark:from-primary-950/40 dark:to-accent-950/40'
                : '',
              isAuto && isSelected
                ? 'border-primary-500 bg-gradient-to-br from-primary-100 to-accent-100 dark:from-primary-900 dark:to-accent-900'
                : '',
              !isAuto && isSelected
                ? 'border-primary-500 bg-primary-50 dark:bg-primary-950'
                : '',
              !isAuto && !isSelected
                ? 'border-[var(--color-border)] bg-[var(--color-surface)]'
                : '',
              isRecommended && !isSelected
                ? 'border-blue-400 ring-1 ring-blue-300 dark:ring-blue-600'
                : '',
              disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            {/* 2-pass 추천 배지 */}
            {confidenceMeta && (
              <span
                className={cn(
                  'absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap',
                  'flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium',
                  confidenceMeta.badgeClass
                )}
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                {confidenceMeta.text[lang]}
              </span>
            )}

            <Icon
              className={cn(
                'h-6 w-6 transition-colors',
                isAuto
                  ? isSelected
                    ? 'text-primary-600 dark:text-primary-300'
                    : 'text-primary-500'
                  : isSelected
                    ? 'text-primary-500'
                    : 'text-[var(--color-text-secondary)]'
              )}
            />
            <div className="text-center">
              <p
                className={cn(
                  'text-sm font-medium',
                  isAuto
                    ? isSelected
                      ? 'text-primary-700 dark:text-primary-300'
                      : 'text-primary-600 dark:text-primary-400'
                    : isSelected
                      ? 'text-primary-600 dark:text-primary-400'
                      : 'text-[var(--color-text-primary)]'
                )}
              >
                {option.labels[language]}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)] line-clamp-2">
                {option.descriptions[language]}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Compact version for smaller spaces
 * AI-GEN-001: Auto 옵션 첫 번째 + 2-pass 추천 배지
 */
export function DiagramTypeSelectorCompact({
  value,
  onChange,
  language = 'en',
  disabled = false,
  className,
  recommendedType,
  recommendedConfidence,
}: DiagramTypeSelectorProps) {
  const lang = (language === 'ko' || language === 'en') ? language : 'en';
  const allOptions: DiagramTypeOption[] = [autoOption, ...diagramTypes];

  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {allOptions.map((option) => {
        const Icon = option.icon;
        const isSelected = value === option.type;
        const isAuto = option.type === 'auto';
        const isRecommended = recommendedType === option.type && option.type !== 'auto';
        const confidenceMeta = isRecommended && recommendedConfidence !== undefined
          ? getConfidenceMeta(recommendedConfidence)
          : null;

        return (
          <div key={option.type} className="relative">
            {confidenceMeta && (
              <span
                className={cn(
                  'absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap z-10',
                  'flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium',
                  confidenceMeta.badgeClass
                )}
              >
                <Sparkles className="h-2.5 w-2.5 shrink-0" />
                {confidenceMeta.text[lang]}
              </span>
            )}
            <button
              type="button"
              onClick={() => onChange(option.type)}
              disabled={disabled}
              title={`${option.labels[language]} - ${option.descriptions[language]}`}
              className={cn(
                'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm transition-all',
                'hover:border-primary-300 hover:bg-[var(--color-hover)]',
                'focus:outline-none',
                isAuto && isSelected
                  ? 'border-primary-500 bg-gradient-to-r from-primary-50 to-accent-50 text-primary-600 dark:from-primary-950 dark:to-accent-950 dark:text-primary-400'
                  : isAuto
                    ? 'border-dashed border-primary-300 text-primary-500'
                    : isSelected
                      ? 'border-primary-500 bg-primary-50 text-primary-600 dark:bg-primary-950 dark:text-primary-400'
                      : 'border-[var(--color-border)] text-[var(--color-text-secondary)]',
                isRecommended && !isSelected
                  ? 'border-blue-400 ring-1 ring-blue-300 dark:ring-blue-600'
                  : '',
                disabled && 'cursor-not-allowed opacity-50'
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{option.labels[language]}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

export { diagramTypes, autoOption };
