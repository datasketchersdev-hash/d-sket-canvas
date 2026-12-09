/**
 * CommandPalette — #1226 MVVM View
 *
 * View 전용: useCommandPalette ViewModel 훅에서 반환된 state/callbacks만 사용.
 * 비즈니스 로직(액션 목록, 검색 필터, 최근 사용) 없음.
 *
 * cmdk 기반 검색 가능한 커맨드 팔레트.
 * ReactFlow 외부(Radix Dialog Portal)에 렌더링하여 ReactFlow 이벤트 충돌 방지.
 *
 * 이벤트 격리: onKeyDown stopPropagation으로 ReactFlow의
 * Delete/Backspace 노드 삭제 방지.
 *
 * 모바일(≤767px): BottomSheet 모드 (#1052)
 * 데스크탑: Radix Dialog 모드
 */

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Command } from 'cmdk';
import { Dialog, DialogContent, DialogTitle } from '@d-sket/design-system';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { BottomSheet } from '@d-sket/design-system';
import { Search, Clock } from 'lucide-react';

import type { CanvasNodeType } from '@/types';
import { useCommandPalette, type CommandAction } from '@/hooks/useCommandPalette';

// ─── CommandPalette Props ─────────────────────────────────────────────────────

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onAddNode: (type: CanvasNodeType) => void;
  onOpenAI?: () => void;
  onOpenExport?: () => void;
  onOpenImport?: () => void;
  onOpenSettings?: () => void;
  onOpenShare?: () => void;
  onOpenHistory?: () => void;
  onSave?: () => void;
  /** 새 캔버스 만들기 (홈으로 이동) */
  onNewCanvas?: () => void;
  /** 화면에 맞추기 */
  onFitView?: () => void;
  /** 그리드 토글 */
  onToggleGrid?: () => void;
  /** 댓글 패널 토글 */
  onToggleComment?: () => void;
  /** #951: 아웃라인 패널 토글 */
  onToggleOutline?: () => void;
  /** Undo */
  onUndo?: () => void;
  /** Redo */
  onRedo?: () => void;
}

// ─── CommandPalette ──────────────────────────────────────────────────────────

export const CommandPalette = memo(function CommandPalette(props: CommandPaletteProps) {
  const { t } = useTranslation('canvas');
  const vm = useCommandPalette(props);

  // 커맨드 내용 — Dialog/BottomSheet 양쪽에서 재사용
  const commandContent = (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      className={[
        'overflow-hidden',
        'border border-[var(--glass-border)]',
        'bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl',
        vm.isMobile ? 'rounded-t-2xl' : 'rounded-2xl',
      ].join(' ')}
    >
      <Command filter={vm.handleFilter} className="flex flex-col">
        {/* 검색 입력 */}
        <div className="flex items-center gap-3 border-b border-[var(--glass-border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" />
          <Command.Input
            ref={vm.inputRef}
            value={vm.search}
            onValueChange={vm.setSearch}
            placeholder={t('commandPalette.placeholder')}
            className={[
              'flex-1 bg-transparent text-sm outline-none',
              'text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]',
            ].join(' ')}
          />
          {!vm.isMobile && (
            <kbd className="inline-flex h-5 items-center gap-0.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-1.5 text-[10px] font-medium text-[var(--color-text-secondary)]">
              ESC
            </kbd>
          )}
        </div>

        {/* 결과 목록 */}
        <Command.List className="max-h-[55dvh] sm:max-h-[420px] overflow-y-auto overscroll-contain p-2">
          <Command.Empty className="py-8 text-center text-sm text-[var(--color-text-secondary)]">
            {t('commandPalette.empty')}
          </Command.Empty>

          {/* 최근 사용 — 검색어 없을 때만 표시 */}
          {!vm.search && vm.recentActions.length > 0 && (
            <Command.Group
              heading={t('commandPalette.recentlyUsed')}
              className="[&_[cmdk-group-heading]]:mb-1 [&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:items-center [&_[cmdk-group-heading]]:gap-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--color-text-secondary)]"
            >
              {vm.recentActions.map((action) => (
                <ActionItem key={action.id} action={action} onRun={vm.runAction} />
              ))}
            </Command.Group>
          )}

          {/* 카테고리별 그룹 */}
          {Object.entries(vm.groupedActions).map(([category, actions]) => (
            <Command.Group
              key={category}
              heading={category}
              className="[&_[cmdk-group-heading]]:mb-1 [&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:items-center [&_[cmdk-group-heading]]:gap-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--color-text-secondary)]"
            >
              {actions.map((action) => (
                <ActionItem key={action.id} action={action} onRun={vm.runAction} />
              ))}
            </Command.Group>
          ))}
        </Command.List>

        {/* 하단 힌트 */}
        <div className="flex items-center justify-between border-t border-[var(--color-border)] px-4 py-2">
          <div className="flex items-center gap-3 text-[10px] text-[var(--color-text-tertiary)]">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {t('commandPalette.recentAutoSave')}
            </span>
          </div>
          {!vm.isMobile && (
            <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-tertiary)]">
              <span className="flex items-center gap-0.5">
                <kbd className="rounded border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-1">↑↓</kbd>
                {t('commandPalette.navigate')}
              </span>
              <span className="flex items-center gap-0.5">
                <kbd className="rounded border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-1">↵</kbd>
                {t('commandPalette.execute')}
              </span>
            </div>
          )}
        </div>
      </Command>
    </div>
  );

  // #1052: 모바일 → BottomSheet, 데스크탑 → Dialog
  if (vm.isMobile) {
    return (
      <BottomSheet
        open={props.isOpen}
        onClose={props.onClose}
        size="lg"
        showCloseButton={false}
        aria-labelledby="cmd-palette-title"
      >
        {commandContent}
      </BottomSheet>
    );
  }

  return (
    <Dialog open={props.isOpen} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        size="full"
        showCloseButton={false}
        className="z-[9998]"
        onInteractOutside={props.onClose}
        aria-label={t('commandPalette.ariaLabel')}
      >
        <VisuallyHidden asChild>
          <DialogTitle>{t('commandPalette.ariaLabel')}</DialogTitle>
        </VisuallyHidden>
        {commandContent}
      </DialogContent>
    </Dialog>
  );
});

// ─── ActionItem ──────────────────────────────────────────────────────────────

interface ActionItemProps {
  action: CommandAction;
  onRun: (action: CommandAction) => void;
}

const ActionItem = memo(function ActionItem({ action, onRun }: ActionItemProps) {
  const Icon = action.icon;
  return (
    <Command.Item
      value={action.id}
      onSelect={() => onRun(action)}
      className={[
        'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2',
        'text-sm text-[var(--color-text-primary)]',
        'transition-colors',
        'data-[selected=true]:bg-[var(--color-primary-50)] data-[selected=true]:text-[var(--color-primary-700)]',
        'dark:data-[selected=true]:bg-[var(--color-primary-950)] dark:data-[selected=true]:text-[var(--color-primary-300)]',
        'hover:bg-[var(--color-surface-elevated)]',
      ].join(' ')}
    >
      <Icon className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" />
      <span className="flex-1 truncate">{action.label}</span>
      {action.shortcut && (
        <kbd className="hidden sm:inline-flex h-5 items-center rounded border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-1.5 text-[10px] font-medium text-[var(--color-text-secondary)]">
          {action.shortcut}
        </kbd>
      )}
    </Command.Item>
  );
});

export default CommandPalette;
