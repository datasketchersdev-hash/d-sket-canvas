/**
 * useNodeTypeChanger — #1228 MVVM ViewModel
 *
 * NodeTypeChanger 컴포넌트의 비즈니스 로직:
 * - showAll 상태 및 리셋 (currentType 변경 시)
 * - 카테고리/표시 타입 파생
 * - handleSelect 콜백
 * - openChat 스토어 바인딩
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import {
  Type,
  StickyNote,
  FileText,
  Link2,
  Layers,
  Code2,
  Globe,
  Circle,
  Square,
  Diamond,
  Users,
  UserCircle2,
  Database,
  Milestone,
  CalendarDays,
  GitBranch,
} from 'lucide-react';
import type { CanvasNodeType } from '@/types/canvas';
import { useChatStore } from '@/store/chatStore';

// ── 타입 메타데이터 ───────────────────────────────────────────────────────────

export interface NodeTypeChangerItem {
  type: CanvasNodeType;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Extra className for the icon — e.g. 'fill-current' on flowchart-end */
  iconClassName?: string;
  category: 'basic' | 'flowchart' | 'erd' | 'mindmap' | 'sequence' | 'orgchart' | 'timeline';
}

export const NODE_TYPE_CHANGER_META: NodeTypeChangerItem[] = [
  // Basic
  { type: 'text',                 icon: Type,         label: 'Text',        category: 'basic' },
  { type: 'sticky',               icon: StickyNote,   label: 'Sticky',      category: 'basic' },
  { type: 'file',                 icon: FileText,     label: 'File',        category: 'basic' },
  { type: 'link',                 icon: Link2,        label: 'Link',        category: 'basic' },
  { type: 'group',                icon: Layers,       label: 'Group',       category: 'basic' },
  { type: 'markdown',             icon: Code2,        label: 'Markdown',    category: 'basic' },
  { type: 'embed',                icon: Globe,        label: 'Embed',       category: 'basic' },
  // Flowchart
  { type: 'flowchart-start',      icon: Circle,                               label: 'Start',       category: 'flowchart' },
  { type: 'flowchart-end',        icon: Circle,       iconClassName: 'fill-current', label: 'End', category: 'flowchart' },
  { type: 'flowchart-process',    icon: Square,                               label: 'Process',     category: 'flowchart' },
  { type: 'flowchart-decision',   icon: Diamond,                              label: 'Decision',    category: 'flowchart' },
  // ERD
  { type: 'erd-entity',           icon: Database,     label: 'Entity',      category: 'erd' },
  // Mindmap
  { type: 'mindmap-root',         icon: GitBranch,    label: 'Root',        category: 'mindmap' },
  { type: 'mindmap-branch',       icon: GitBranch,    label: 'Branch',      category: 'mindmap' },
  { type: 'mindmap-leaf',         icon: GitBranch,    label: 'Leaf',        category: 'mindmap' },
  // Sequence
  { type: 'sequence-participant', icon: Users,        label: 'Participant', category: 'sequence' },
  // Org Chart
  { type: 'org-profile',          icon: UserCircle2,  label: 'Profile',     category: 'orgchart' },
  // Timeline
  { type: 'timeline-event',       icon: CalendarDays, label: 'Event',       category: 'timeline' },
  { type: 'timeline-milestone',   icon: Milestone,    label: 'Milestone',   category: 'timeline' },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function getCategoryForType(
  type: CanvasNodeType | undefined,
): NodeTypeChangerItem['category'] {
  if (!type) return 'basic';
  return NODE_TYPE_CHANGER_META.find((m) => m.type === type)?.category ?? 'basic';
}

function getPrimaryTypes(
  category: NodeTypeChangerItem['category'],
): NodeTypeChangerItem[] {
  return NODE_TYPE_CHANGER_META.filter((m) => m.category === category);
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface UseNodeTypeChangerOptions {
  currentType: CanvasNodeType | undefined;
  selectedNodeIds: string[];
  onChangeType: (nodeIds: string[], newType: CanvasNodeType) => void;
}

export interface UseNodeTypeChangerResult {
  showAll: boolean;
  toggleShowAll: () => void;
  displayedTypes: NodeTypeChangerItem[];
  handleSelect: (newType: CanvasNodeType) => void;
  openChat: () => void;
}

export function useNodeTypeChanger({
  currentType,
  selectedNodeIds,
  onChangeType,
}: UseNodeTypeChangerOptions): UseNodeTypeChangerResult {
  const [showAll, setShowAll] = useState(false);
  const openChat = useChatStore((s) => s.openChat);

  // 현재 타입이 바뀌면 "더보기" 상태 초기화
  useEffect(() => {
    setShowAll(false);
  }, [currentType]);

  const currentCategory = useMemo(
    () => getCategoryForType(currentType),
    [currentType],
  );
  const primaryTypes = useMemo(
    () => getPrimaryTypes(currentCategory),
    [currentCategory],
  );
  const displayedTypes = useMemo(
    () => (showAll ? NODE_TYPE_CHANGER_META : primaryTypes),
    [showAll, primaryTypes],
  );

  const handleSelect = useCallback(
    (newType: CanvasNodeType) => {
      if (newType !== currentType) {
        onChangeType(selectedNodeIds, newType);
      }
    },
    [currentType, onChangeType, selectedNodeIds],
  );

  const toggleShowAll = useCallback(() => setShowAll((v) => !v), []);

  return { showAll, toggleShowAll, displayedTypes, handleSelect, openChat };
}
