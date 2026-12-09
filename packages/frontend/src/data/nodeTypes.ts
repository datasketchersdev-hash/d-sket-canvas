/**
 * Node type metadata — single source of truth (#521)
 *
 * NodePalette와 CommandPalette에서 중복 정의되던 노드 타입별 아이콘/메타를 한곳으로 통합.
 */

import {
  Type,
  Image,
  Link,
  LayoutGrid,
  StickyNote,
  Youtube,
  FileText,
  Play,
  Square,
  HelpCircle as DiamondFallback,
  CircleDot,
  GitBranch,
  Leaf,
  Table2,
  User,
  UserCircle,
  CalendarDays,
  Flag,
  Code2,
  Database,
  Brain,
  Network,
  Milestone,
  Users,
  Calendar,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CanvasNodeType } from '@/types';

// ─── Per-node metadata ────────────────────────────────────────────────────────

export interface NodeTypeMeta {
  type: CanvasNodeType;
  /** Palette icon (NodePalette 기준) */
  icon: React.ComponentType<{ className?: string }>;
  /** CommandPalette icon (팔레트 아이콘과 다른 경우에만 정의) */
  commandIcon?: LucideIcon;
  /** i18n key suffix for nodePalette.types.{key}.label */
  paletteKey: string;
  /** i18n key suffix for commandPalette.nodes.{key} */
  commandKey: string;
  /** Keyboard shortcut (NodePalette) */
  shortcut?: string;
}

/**
 * 전체 노드 타입 메타데이터 목록.
 * NodePalette는 `paletteKey`, CommandPalette는 `commandKey`를 사용.
 */
export const NODE_TYPE_META: NodeTypeMeta[] = [
  {
    type: 'text',
    icon: Type,
    paletteKey: 'text',
    commandKey: 'text',
    shortcut: 'T',
  },
  {
    type: 'file',
    icon: Image,
    paletteKey: 'file',
    commandKey: 'file',
    shortcut: 'F',
  },
  {
    type: 'link',
    icon: Link,
    paletteKey: 'link',
    commandKey: 'link',
    shortcut: 'L',
  },
  {
    type: 'group',
    icon: LayoutGrid,
    paletteKey: 'group',
    commandKey: 'group',
    shortcut: 'G',
  },
  {
    type: 'sticky',
    icon: StickyNote,
    paletteKey: 'sticky',
    commandKey: 'sticky',
    shortcut: 'S',
  },
  {
    type: 'embed',
    // eslint-disable-next-line deprecation/deprecation -- lucide v1.0 시점에 simpleicons SVG로 교체
    icon: Youtube,
    paletteKey: 'embed',
    commandKey: 'embed',
    shortcut: 'Y',
  },
  {
    type: 'markdown',
    icon: FileText,
    commandIcon: Code2,
    paletteKey: 'markdown',
    commandKey: 'markdown',
    shortcut: 'M',
  },
  {
    type: 'flowchart-start',
    icon: Play,
    paletteKey: 'flowchart-start',
    commandKey: 'flowchartStart',
  },
  {
    type: 'flowchart-end',
    icon: Square,
    paletteKey: 'flowchart-end',
    commandKey: 'flowchartEnd',
  },
  {
    type: 'flowchart-decision',
    icon: DiamondFallback,
    commandIcon: GitBranch,
    paletteKey: 'flowchart-decision',
    commandKey: 'flowchartDecision',
  },
  {
    type: 'flowchart-process',
    icon: Square,
    paletteKey: 'flowchart-process',
    commandKey: 'flowchartProcess',
  },
  {
    type: 'mindmap-root',
    icon: CircleDot,
    commandIcon: Brain,
    paletteKey: 'mindmap-root',
    commandKey: 'mindmapRoot',
  },
  {
    type: 'mindmap-branch',
    icon: GitBranch,
    commandIcon: Network,
    paletteKey: 'mindmap-branch',
    commandKey: 'mindmapBranch',
  },
  {
    type: 'mindmap-leaf',
    icon: Leaf,
    commandIcon: Milestone,
    paletteKey: 'mindmap-leaf',
    commandKey: 'mindmapLeaf',
  },
  {
    type: 'erd-entity',
    icon: Table2,
    commandIcon: Database,
    paletteKey: 'erd-entity',
    commandKey: 'erdEntity',
  },
  {
    type: 'sequence-participant',
    icon: User,
    commandIcon: Users,
    paletteKey: 'sequence-participant',
    commandKey: 'sequenceParticipant',
  },
  {
    type: 'org-profile',
    icon: UserCircle,
    paletteKey: 'org-profile',
    commandKey: 'orgProfile',
  },
  {
    type: 'timeline-event',
    icon: CalendarDays,
    commandIcon: Calendar,
    paletteKey: 'timeline-event',
    commandKey: 'timelineEvent',
  },
  {
    type: 'timeline-milestone',
    icon: Flag,
    commandIcon: Milestone,
    paletteKey: 'timeline-milestone',
    commandKey: 'timelineMilestone',
  },
];

/**
 * CommandPalette용 아이콘 맵 — NODE_ICONS 대체
 * commandIcon이 있으면 commandIcon, 없으면 icon 사용
 */
export const NODE_COMMAND_ICONS: Partial<Record<string, LucideIcon>> = Object.fromEntries(
  NODE_TYPE_META.map((m) => [m.type, (m.commandIcon ?? m.icon) as LucideIcon]),
);

/**
 * CommandPalette용 i18n 키 맵 — NODE_TYPE_TO_I18N_KEY 대체
 */
export const NODE_TYPE_TO_COMMAND_KEY: Partial<Record<string, string>> = Object.fromEntries(
  NODE_TYPE_META.map((m) => [m.type, m.commandKey]),
);
