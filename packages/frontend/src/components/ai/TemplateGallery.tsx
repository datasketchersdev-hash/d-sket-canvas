/**
 * Template Gallery Component
 * Display available prompt templates for AI generation
 */

import * as React from 'react';
import {
  GitBranch,
  Workflow,
  Network,
  Clock,
  Users,
  FileText,
  ArrowRight,
  Database,
  Layout,
  Settings,
  Shapes,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { useAIResourceVM } from '@/hooks/mvvm/useAIResourceVM';
import type { DiagramType, Template, Language } from '@/types/ai';

type LanguageLabels = { en: string; ko: string; ja: string; zh: string; es: string; fr: string; de: string };

const diagramTypeIcons: Record<DiagramType, LucideIcon> = {
  auto: Sparkles,
  mindmap: GitBranch,
  flowchart: Workflow,
  architecture: Network,
  timeline: Clock,
  orgchart: Users,
  sequence: ArrowRight,
  erd: Database,
  wireframe: Layout,
  process: Settings,
  custom: Shapes,
};

const diagramTypeLabels: Record<DiagramType, LanguageLabels> = {
  auto: { en: 'Auto (AI)', ko: 'Auto (AI 추천)', ja: 'Auto (AI)', zh: 'Auto (AI推荐)', es: 'Auto (IA)', fr: 'Auto (IA)', de: 'Auto (KI)' },
  mindmap: { en: 'Mind Map', ko: '마인드맵', ja: 'マインドマップ', zh: '思维导图', es: 'Mapa mental', fr: 'Carte mentale', de: 'Mindmap' },
  flowchart: { en: 'Flowchart', ko: '순서도', ja: 'フローチャート', zh: '流程图', es: 'Diagrama de flujo', fr: 'Organigramme', de: 'Flussdiagramm' },
  architecture: { en: 'Architecture', ko: '아키텍처', ja: 'アーキテクチャ', zh: '架构图', es: 'Arquitectura', fr: 'Architecture', de: 'Architektur' },
  timeline: { en: 'Timeline', ko: '타임라인', ja: 'タイムライン', zh: '时间线', es: 'Cronologia', fr: 'Chronologie', de: 'Zeitachse' },
  orgchart: { en: 'Org Chart', ko: '조직도', ja: '組織図', zh: '组织图', es: 'Organigrama', fr: 'Organigramme', de: 'Organigramm' },
  sequence: { en: 'Sequence', ko: '시퀀스', ja: 'シーケンス', zh: '序列图', es: 'Secuencia', fr: 'Sequence', de: 'Sequenz' },
  erd: { en: 'ERD', ko: 'ERD', ja: 'ERD', zh: 'ER图', es: 'ERD', fr: 'ERD', de: 'ERD' },
  wireframe: { en: 'Wireframe', ko: '와이어프레임', ja: 'ワイヤーフレーム', zh: '线框图', es: 'Wireframe', fr: 'Wireframe', de: 'Wireframe' },
  process: { en: 'Process', ko: '프로세스', ja: 'プロセス', zh: '流程', es: 'Proceso', fr: 'Processus', de: 'Prozess' },
  custom: { en: 'Custom', ko: '커스텀', ja: 'カスタム', zh: '自定义', es: 'Personalizado', fr: 'Personnalise', de: 'Benutzerdefiniert' },
};

interface TemplateGalleryProps {
  onSelect: (template: Template) => void;
  selectedType?: DiagramType;
  language?: Language;
  className?: string;
}

/**
 * TemplateGallery - Display and select prompt templates
 */
export default function TemplateGallery({
  onSelect,
  selectedType,
  language = 'en',
  className,
}: TemplateGalleryProps) {
  const { templates, isLoadingTemplates, fetchTemplates } = useAIResourceVM();

  React.useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  // Filter templates by selected type
  const filteredTemplates = selectedType
    ? templates.filter((t) => t.diagramType === selectedType)
    : templates;

  if (isLoadingTemplates) {
    return (
      <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', className)}>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]"
          />
        ))}
      </div>
    );
  }

  if (filteredTemplates.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--color-border)] py-8',
          className
        )}
      >
        <FileText className="h-8 w-8 text-[var(--color-text-tertiary)]" />
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
          {language === 'ko'
            ? '선택한 유형에 대한 템플릿이 없습니다'
            : language === 'ja'
            ? '選択したタイプのテンプレートはありません'
            : 'No templates available for selected type'}
        </p>
      </div>
    );
  }

  return (
    <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', className)}>
      {filteredTemplates.map((template) => (
        <TemplateCard
          key={template.id}
          template={template}
          onSelect={onSelect}
          language={language}
        />
      ))}
    </div>
  );
}

/**
 * Individual template card
 */
interface TemplateCardProps {
  template: Template;
  onSelect: (template: Template) => void;
  language: Language;
}

function TemplateCard({ template, onSelect, language }: TemplateCardProps) {
  const Icon = diagramTypeIcons[template.diagramType];
  const typeLabel = diagramTypeLabels[template.diagramType][language];

  return (
    <button
      type="button"
      onClick={() => onSelect(template)}
      className={cn(
        'flex flex-col items-start gap-2 rounded-lg border border-[var(--color-border)] p-4 text-left',
        'bg-[var(--color-surface)] transition-all duration-200',
        'hover:border-primary-300 hover:bg-[var(--color-hover)] hover:shadow-sm',
        'focus:outline-none'
      )}
    >
      <div className="flex w-full items-center justify-between">
        <h3 className="font-medium text-[var(--color-text-primary)]">
          {template.name}
        </h3>
        <div className="flex items-center gap-1 rounded-full bg-[var(--color-hover)] px-2 py-0.5">
          <Icon className="h-3 w-3 text-[var(--color-text-tertiary)]" />
          <span className="text-xs text-[var(--color-text-tertiary)]">{typeLabel}</span>
        </div>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)] line-clamp-2">
        {template.description}
      </p>
      {template.thumbnail && (
        <div className="mt-1 h-16 w-full overflow-hidden rounded bg-[var(--color-hover)]">
          <img
            src={template.thumbnail}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        </div>
      )}
    </button>
  );
}

/**
 * Compact template list for quick selection
 */
interface TemplateListCompactProps {
  onSelect: (template: Template) => void;
  selectedType?: DiagramType;
  language?: Language;
  className?: string;
}

export function TemplateListCompact({
  onSelect,
  selectedType,
  language: _language = 'en',
  className,
}: TemplateListCompactProps) {
  const { templates } = useAIResourceVM();

  const filteredTemplates = selectedType
    ? templates.filter((t) => t.diagramType === selectedType)
    : templates;

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {filteredTemplates.slice(0, 5).map((template) => {
        const Icon = diagramTypeIcons[template.diagramType];

        return (
          <button
            key={template.id}
            type="button"
            onClick={() => onSelect(template)}
            title={template.description}
            className={cn(
              'flex items-center gap-1.5 rounded-full border border-[var(--color-border)] px-3 py-1.5',
              'text-sm text-[var(--color-text-secondary)]',
              'hover:border-primary-300 hover:bg-[var(--color-hover)] hover:text-primary-600',
              'focus:outline-none',
              'transition-all'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{template.name}</span>
          </button>
        );
      })}
    </div>
  );
}
