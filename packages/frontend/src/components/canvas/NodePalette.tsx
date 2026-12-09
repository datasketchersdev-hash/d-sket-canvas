/**
 * NodePalette — #1155-2 MVVM View
 *
 * View 전용: useNodePalette ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(모드 감지, touch drag, DnD) 없음.
 */

import { memo, useState, useRef, useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Panel } from '@xyflow/react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';
import type { CanvasNodeType } from '@/types';
import { useNodePalette, MODES, type DiagramMode, type ModeConfig } from '@/hooks/useNodePalette';

// ── Component props ───────────────────────────────────────────────────────────

interface NodePaletteProps {
  onDragStart?: (type: CanvasNodeType) => void;
  onAddNode?: (type: CanvasNodeType) => void;
  onAddNodeAtPosition?: (type: CanvasNodeType, screenPos: { x: number; y: number }) => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  /** AI 생성 버튼 클릭 시 호출. 미지정 시 버튼은 표시되지 않음. */
  onAIGenerate?: () => void;
}

// ── Mode selector (pure UI sub-component) ─────────────────────────────────────

interface ModeSelectorProps {
  selected: DiagramMode;
  onSelect: (mode: DiagramMode) => void;
  expanded: boolean;
}

function ModeSelector({ selected, onSelect, expanded }: ModeSelectorProps) {
  const { t } = useTranslation('canvas');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const listboxRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selectedMode: ModeConfig = MODES.find((m) => m.id === selected) ?? MODES[0]!;

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = MODES.findIndex((m) => m.id === selected);
      setFocusedIndex(idx >= 0 ? idx : 0);
    } else {
      setFocusedIndex(-1);
    }
  }, [open, selected]);

  useEffect(() => {
    if (!open || focusedIndex < 0 || !listboxRef.current) return;
    const options = listboxRef.current.querySelectorAll<HTMLButtonElement>('[role="option"]');
    options[focusedIndex]?.focus();
  }, [open, focusedIndex]);

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    switch (e.key) {
      case 'ArrowDown': case 'Enter': case ' ':
        e.preventDefault(); setOpen(true); break;
      case 'Escape':
        e.preventDefault(); setOpen(false); break;
    }
  };

  const handleListKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault(); setFocusedIndex((p) => (p + 1) % MODES.length); break;
      case 'ArrowUp':
        e.preventDefault(); setFocusedIndex((p) => (p - 1 + MODES.length) % MODES.length); break;
      case 'Home':
        e.preventDefault(); setFocusedIndex(0); break;
      case 'End':
        e.preventDefault(); setFocusedIndex(MODES.length - 1); break;
      case 'Enter': case ' ':
        e.preventDefault();
        if (focusedIndex >= 0 && MODES[focusedIndex]) {
          onSelect(MODES[focusedIndex]!.id);
          setOpen(false);
          triggerRef.current?.focus();
        }
        break;
      case 'Escape':
        e.preventDefault(); setOpen(false); triggerRef.current?.focus(); break;
      case 'Tab':
        setOpen(false); break;
    }
  };

  if (expanded) {
    return (
      <div className="px-1 pb-1">
        <div className="flex flex-wrap gap-1">
          {MODES.map((mode) => (
            <button
              key={mode.id}
              onClick={() => onSelect(mode.id)}
              className={cn(
                'flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors',
                selected === mode.id
                  ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
                  : 'bg-[var(--color-hover)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              )}
              aria-pressed={selected === mode.id}
              title={t(mode.labelKey)}
            >
              <span aria-hidden="true">{mode.icon}</span>
              {t(mode.labelKey)}
            </button>
          ))}
        </div>
        <div className="mt-1.5 border-t border-[var(--glass-border)]" />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex justify-start">
      <button
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-lg text-sm',
          'hover:bg-[var(--color-hover)] transition-colors focus:outline-none'
        )}
        aria-label={t('nodePalette.selectMode')}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={`${selectedMode.icon} ${t(selectedMode.labelKey)}`}
      >
        <span>{selectedMode.icon}</span>
      </button>

      {open && (
        <div
          ref={listboxRef}
          className={cn(
            'absolute left-0 bottom-full mb-2',
            'w-36 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-lg py-1'
          )}
          role="listbox"
          aria-label={t('nodePalette.selectMode')}
          onKeyDown={handleListKeyDown}
          style={{ zIndex: Z_INDEX.dropdown }}
        >
          {MODES.map((mode, idx) => (
            <button
              key={mode.id}
              role="option"
              aria-selected={selected === mode.id}
              tabIndex={focusedIndex === idx ? 0 : -1}
              onClick={() => { onSelect(mode.id); setOpen(false); triggerRef.current?.focus(); }}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-xs text-[var(--color-text-primary)] transition-colors',
                'hover:bg-[var(--color-hover)] focus:outline-none focus:bg-[var(--color-hover)]',
                selected === mode.id && 'bg-[var(--color-surface-hover)] font-medium'
              )}
            >
              <span className="w-4 text-center" aria-hidden="true">{mode.icon}</span>
              {t(mode.labelKey)}
              {selected === mode.id && (
                <span className="ml-auto size-1.5 rounded-full bg-current" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main component (View only) ─────────────────────────────────────────────────

const NodePalette = memo(function NodePalette({
  onDragStart,
  onAddNode,
  onAddNodeAtPosition,
  onAIGenerate,
}: NodePaletteProps) {
  const { t } = useTranslation('canvas');
  const vm = useNodePalette({ onDragStart, onAddNode, onAddNodeAtPosition });

  const ghostConfig = vm.ghost ? vm.activeNodeConfigs.find((c) => c.type === vm.ghost?.type) ?? null : null;
  const GhostIcon = ghostConfig?.icon;
  const ghostLabel = ghostConfig ? t(ghostConfig.labelKey) : null;

  return (
    <>
      <Panel position="bottom-center" className="!bottom-4 hidden md:block">
        <div
          role="toolbar"
          aria-label={t('nodePalette.ariaLabel')}
          className="flex items-center gap-1 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-bar)] backdrop-blur-xl px-2 py-1.5 shadow-lg shadow-black/10"
        >
          <ModeSelector selected={vm.mode} onSelect={vm.handleModeSelect} expanded={false} />

          <div className="mx-0.5 h-6 w-px shrink-0 bg-[var(--glass-border)]" />

          {vm.activeNodeConfigs.map(({ type, icon: Icon, labelKey, shortcut }) => {
            const label = t(labelKey);
            return (
              <button
                key={type}
                draggable
                onDragStart={(e) => vm.handleDragStart(e, type)}
                onClick={() => vm.handleClick(type)}
                onTouchStart={(e) => vm.handleTouchStart(e, type)}
                data-testid={`palette-${type}`}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg transition-all active:scale-95',
                  'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]',
                  'focus:outline-none cursor-grab active:cursor-grabbing'
                )}
                aria-label={shortcut ? t('nodePalette.addNodeShortcut', { label, shortcut }) : t('nodePalette.addNode', { label })}
                title={shortcut ? `${label} [${shortcut}]` : label}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          <div className="mx-0.5 h-6 w-px shrink-0 bg-[var(--glass-border)]" />

          {onAIGenerate && (
            <button
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-lg transition-all active:scale-95',
                'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] focus:outline-none'
              )}
              onClick={onAIGenerate}
              title={t('nodePalette.aiGenerateHint')}
            >
              <Sparkles className="h-4 w-4" />
            </button>
          )}
        </div>
      </Panel>

      {vm.ghost && GhostIcon &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: vm.ghost.x - 24,
              top: vm.ghost.y - 40,
              pointerEvents: 'none',
              zIndex: 9999,
              transform: 'scale(1.05)',
            }}
            className="flex flex-col items-center gap-1 rounded-lg border border-primary-500 bg-[var(--color-surface)] px-3 py-2 shadow-xl opacity-90"
          >
            <GhostIcon className="h-5 w-5 text-primary-500" />
            <span className="text-[10px] font-medium text-primary-500">{ghostLabel}</span>
          </div>,
          document.body
        )}
    </>
  );
});

export default NodePalette;
