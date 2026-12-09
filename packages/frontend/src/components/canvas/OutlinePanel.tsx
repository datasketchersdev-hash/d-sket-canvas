import { useRef, useEffect, useCallback } from 'react';
import {
  List,
  ChevronRight,
  ChevronDown,
  X,
  GripVertical,
  Search,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';
import * as VisuallyHidden from '@radix-ui/react-visually-hidden';
import { EditorSidePanel } from '@/components/editor/EditorSidePanel';
import { PanelHeader } from '@/components/common/PanelHeader';
import { EDITOR_PANEL_CLASSES } from '@/lib/constants/ui-dimensions';
import type { CanvasNode, CanvasNodeType } from '@/types';
import { useOutlinePanelVM, type OutlineTreeNode } from '@/hooks/mvvm/useOutlinePanelVM';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface OutlinePanelProps {
  isOpen: boolean;
  onClose: () => void;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const NODE_TYPE_LABELS: Record<CanvasNodeType, string> = {
  text: 'T',
  file: 'F',
  link: 'L',
  group: 'G',
  sticky: 'S',
  embed: 'E',
  markdown: 'M',
  'erd-entity': 'ERD',
  'flowchart-decision': '◇',
  'flowchart-start': '●',
  'flowchart-end': '◎',
  'flowchart-process': '▭',
  'mindmap-root': '◉',
  'mindmap-branch': '◈',
  'mindmap-leaf': '◆',
  'sequence-participant': 'SEQ',
  'org-profile': 'ORG',
  'timeline-event': '📅',
  'timeline-milestone': '🏁',
  draw: '✏️',
};

function getNodeDisplayText(node: CanvasNode): string {
  const d = node.data;
  return d.text || d.label || d.content?.slice(0, 60) || d.url || `(${d.type})`;
}

/* ------------------------------------------------------------------ */
/*  OutlineItem                                                        */
/* ------------------------------------------------------------------ */

interface OutlineItemProps {
  item: OutlineTreeNode;
  depth: number;
  selectedNodeIds: string[];
  editingId: string | null;
  onSelect: (id: string) => void;
  onStartEdit: (id: string) => void;
  onFinishEdit: (id: string, text: string) => void;
  onCancelEdit: () => void;
  collapsedIds: Set<string>;
  onToggleCollapse: (id: string) => void;
  searchQuery: string;
}

function OutlineItem({
  item,
  depth,
  selectedNodeIds,
  editingId,
  onSelect,
  onStartEdit,
  onFinishEdit,
  onCancelEdit,
  collapsedIds,
  onToggleCollapse,
  searchQuery,
}: OutlineItemProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { node, children } = item;
  const isSelected = selectedNodeIds.includes(node.id);
  const isEditing = editingId === node.id;
  const isCollapsed = collapsedIds.has(node.id);
  const hasChildren = children.length > 0;
  const displayText = getNodeDisplayText(node);
  const typeLabel = NODE_TYPE_LABELS[node.data.type] ?? node.data.type;

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        onFinishEdit(node.id, (e.target as HTMLInputElement).value);
      } else if (e.key === 'Escape') {
        onCancelEdit();
      }
    },
    [node.id, onFinishEdit, onCancelEdit],
  );

  // Hide items that don't match search
  if (searchQuery) {
    const matchesSelf = displayText.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesChild = children.some(function hasMatch(c: OutlineTreeNode): boolean {
      const t = getNodeDisplayText(c.node);
      return t.toLowerCase().includes(searchQuery.toLowerCase()) || c.children.some(hasMatch);
    });
    if (!matchesSelf && !matchesChild) return null;
  }

  return (
    <>
      <div
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={hasChildren ? !isCollapsed : undefined}
        className={`group flex items-center gap-1 rounded-md px-2 py-1 text-sm cursor-pointer select-none transition-colors
          ${isSelected ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300' : 'hover:bg-[var(--color-surface-hover)]'}
        `}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => onStartEdit(node.id)}
      >
        {/* Collapse toggle */}
        {hasChildren ? (
          <button
            className="shrink-0 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse(node.id);
            }}
            aria-label={isCollapsed ? 'Expand' : 'Collapse'}
          >
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
            )}
          </button>
        ) : (
          <span className="w-[18px] shrink-0" />
        )}

        {/* Type badge */}
        <span className="shrink-0 w-8 text-center text-[10px] font-mono text-[var(--color-text-tertiary)] uppercase">
          {typeLabel}
        </span>

        {/* Text or edit input */}
        {isEditing ? (
          <input
            ref={inputRef}
            className="flex-1 min-w-0 rounded border border-primary-400 bg-[var(--color-surface)] px-1.5 py-0.5 text-sm text-[var(--color-text-primary)] outline-none"
            defaultValue={node.data.text ?? node.data.label ?? node.data.content ?? ''}
            onKeyDown={handleKeyDown}
            onBlur={(e) => onFinishEdit(node.id, e.target.value)}
          />
        ) : (
          <span className="flex-1 min-w-0 truncate text-[var(--color-text-primary)]">
            {displayText}
          </span>
        )}

        {/* Drag handle (visual only for now) */}
        <GripVertical className="hidden group-hover:block h-3.5 w-3.5 shrink-0 text-[var(--color-text-tertiary)]" />
      </div>

      {/* Children */}
      {hasChildren && !isCollapsed && children.map((child) => (
        <OutlineItem
          key={child.node.id}
          item={child}
          depth={depth + 1}
          selectedNodeIds={selectedNodeIds}
          editingId={editingId}
          onSelect={onSelect}
          onStartEdit={onStartEdit}
          onFinishEdit={onFinishEdit}
          onCancelEdit={onCancelEdit}
          collapsedIds={collapsedIds}
          onToggleCollapse={onToggleCollapse}
          searchQuery={searchQuery}
        />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  OutlinePanel                                                       */
/* ------------------------------------------------------------------ */

export function OutlinePanel({ isOpen, onClose }: OutlinePanelProps) {
  const {
    t,
    nodes,
    tree,
    selectedNodeIds,
    editingId,
    collapsedIds,
    searchQuery,
    setSearchQuery,
    handleSelect,
    handleStartEdit,
    handleFinishEdit,
    handleCancelEdit,
    handleToggleCollapse,
  } = useOutlinePanelVM();

  const panelInner = (
    <>
      <PanelHeader
        icon={List}
        title={t('outline.title', 'Outline')}
        badge={nodes.length > 0 ? (
          <span className={EDITOR_PANEL_CLASSES.countBadge}>{nodes.length}</span>
        ) : null}
        actions={(
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close outline">
            <X className="h-4 w-4" />
          </Button>
        )}
      />

      <div className="border-b border-[var(--glass-border)] px-4 py-3">
        <div className="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5">
          <Search className="h-3.5 w-3.5 text-[var(--color-text-tertiary)]" />
          <input
            type="text"
            placeholder={t('outline.search', 'Search nodes...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)] outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3" role="tree">
        {tree.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <List className="h-12 w-12 text-[var(--color-text-tertiary)]" />
            <p className="mt-4 text-sm text-[var(--color-text-secondary)]">
              {t('outline.empty', 'No nodes yet')}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {tree.map((item) => (
              <OutlineItem
                key={item.node.id}
                item={item}
                depth={0}
                selectedNodeIds={selectedNodeIds}
                editingId={editingId}
                onSelect={handleSelect}
                onStartEdit={handleStartEdit}
                onFinishEdit={handleFinishEdit}
                onCancelEdit={handleCancelEdit}
                collapsedIds={collapsedIds}
                onToggleCollapse={handleToggleCollapse}
                searchQuery={searchQuery}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      <EditorSidePanel isOpen={isOpen} className="hidden md:flex" data-testid="outline-panel">
        {panelInner}
      </EditorSidePanel>

      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          size="sm"
          showCloseButton={false}
          className="md:hidden fixed inset-x-0 bottom-0 top-auto translate-y-0 max-h-[55dvh] rounded-t-2xl rounded-b-none p-0"
          data-testid="outline-panel-mobile"
        >
          <VisuallyHidden.Root>
            <DialogTitle>{t('outline.title', 'Outline')}</DialogTitle>
          </VisuallyHidden.Root>

          {/* Drag handle */}
          <div className="flex justify-center py-2">
            <div className="h-1 w-10 rounded-full bg-[rgb(var(--color-text-tertiary-rgb)/40%)]" />
          </div>

          {panelInner}
        </DialogContent>
      </Dialog>
    </>
  );
}
