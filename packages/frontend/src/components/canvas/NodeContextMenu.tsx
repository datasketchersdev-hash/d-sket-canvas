/**
 * NodeContextMenu — 모바일 노드 컨텍스트 메뉴
 *
 * 노드를 길게 눌렀을 때 표시되는 액션 메뉴.
 * 데스크탑(sm 이상)에서는 기존 우클릭 메뉴를 사용하므로 숨김.
 *
 * ## 사용
 * - useLongPress 훅과 연동
 * - fixed 포지션, position prop 좌표에 표시
 * - 바깥 클릭/터치 시 닫힘
 *
 * @see docs/frontend.md § 모바일 터치
 */

import { memo } from 'react';
import {
  Copy,
  CopyPlus,
  Trash2,
  Palette,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  Type,
  StickyNote,
  Code2,
  Layers,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { NodeMenuItem } from '@d-sket/design-system';
import type { CanvasNodeType } from '@/types/canvas';
import { useNodeContextMenu } from './useNodeContextMenu';

// ─── Types ─────────────────────────────────────────────────────────────────

export type NodeContextMenuAction =
  | 'copy'
  | 'delete'
  | 'duplicate'
  | 'color'
  | 'ai-analyze'
  | { type: 'convert'; newType: CanvasNodeType }
  | { type: 'color-change'; color: string };

/** 타입 변환 서브메뉴에서 제공하는 변환 대상 타입 목록 */
const CONVERTIBLE_TYPES: Array<{
  type: CanvasNodeType;
  label: string;
  icon: React.ReactNode;
}> = [
  { type: 'text',     label: 'Text',     icon: <Type className="h-4 w-4" /> },
  { type: 'sticky',   label: 'Sticky',   icon: <StickyNote className="h-4 w-4" /> },
  { type: 'markdown', label: 'Markdown', icon: <Code2 className="h-4 w-4" /> },
  { type: 'group',    label: 'Group',    icon: <Layers className="h-4 w-4" /> },
];

export interface NodeContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number };
  nodeId: string;
  /** 현재 노드의 타입 — 변환 서브메뉴에서 현재 타입 강조 및 필터링에 사용 */
  currentNodeType?: CanvasNodeType;
  /** 현재 노드의 색상 키 ('1'~'6') — 색상 서브메뉴에서 현재 색상 강조에 사용 */
  currentColor?: string;
  onClose: () => void;
  onAction: (action: NodeContextMenuAction) => void;
}


const MenuDivider = memo(function MenuDivider() {
  return <div className="mx-2 h-px bg-[var(--glass-border)]" />;
});

// ─── Color palette data ─────────────────────────────────────────────────────

/** 6색 팔레트 — node-colors.ts의 '1'~'6' 매핑과 동일 */
const COLOR_SWATCHES: Array<{ key: string; bg: string; ring: string }> = [
  { key: '1', bg: 'bg-red-400',    ring: 'ring-red-500' },
  { key: '2', bg: 'bg-orange-400', ring: 'ring-orange-500' },
  { key: '3', bg: 'bg-yellow-400', ring: 'ring-yellow-500' },
  { key: '4', bg: 'bg-green-400',  ring: 'ring-green-500' },
  { key: '5', bg: 'bg-blue-400',   ring: 'ring-blue-500' },
  { key: '6', bg: 'bg-purple-400', ring: 'ring-purple-500' },
];

// ─── ColorSubMenu ───────────────────────────────────────────────────────────

interface ColorSubMenuProps {
  currentColor: string | undefined;
  onSelect: (color: string) => void;
  onBack: () => void;
}

const ColorSubMenu = memo(function ColorSubMenu({ currentColor, onSelect, onBack }: ColorSubMenuProps) {
  const { t } = useTranslation('canvas');
  return (
    <div>
      {/* 뒤로가기 헤더 */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          onBack();
        }}
        className={cn(
          'flex w-full items-center gap-2 px-3 py-2.5 text-xs font-medium',
          'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)]',
          'transition-colors',
        )}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        <span>{t('contextMenu.changeColor')}</span>
      </button>

      <MenuDivider />

      {/* 색상 스와치 그리드 */}
      <div className="flex flex-wrap justify-center gap-2 px-4 py-3">
        {COLOR_SWATCHES.map((swatch) => (
          <button
            key={swatch.key}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect(swatch.key);
            }}
            className={cn(
              'h-8 w-8 rounded-full transition-transform active:scale-90',
              swatch.bg,
              currentColor === swatch.key && `ring-2 ring-offset-2 ${swatch.ring}`,
            )}
            aria-label={`Color ${swatch.key}`}
          />
        ))}
      </div>
    </div>
  );
});

// ─── ConvertSubMenu ─────────────────────────────────────────────────────────

interface ConvertSubMenuProps {
  currentNodeType: CanvasNodeType | undefined;
  onSelect: (newType: CanvasNodeType) => void;
  onBack: () => void;
}

const ConvertSubMenu = memo(function ConvertSubMenu({ currentNodeType, onSelect, onBack }: ConvertSubMenuProps) {
  const { t } = useTranslation('canvas');
  return (
    <div>
      {/* 뒤로가기 헤더 */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          onBack();
        }}
        className={cn(
          'flex w-full items-center gap-2 px-3 py-2.5 text-xs font-medium',
          'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)]',
          'transition-colors',
        )}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        <span>{t('contextMenu.convertSubMenu.backLabel')}</span>
      </button>

      <MenuDivider />

      {CONVERTIBLE_TYPES.map((meta) => (
        <NodeMenuItem
          key={meta.type}
          icon={meta.icon}
          label={meta.label}
          active={meta.type === currentNodeType}
          onClick={() => onSelect(meta.type)}
        />
      ))}
    </div>
  );
});

// ─── NodeContextMenu ────────────────────────────────────────────────────────

export const NodeContextMenu = memo(function NodeContextMenu({
  isOpen,
  position,
  nodeId: _nodeId,
  currentNodeType,
  currentColor,
  onClose,
  onAction,
}: NodeContextMenuProps) {
  const {
    t,
    menuRef,
    showConvertMenu,
    setShowConvertMenu,
    showColorMenu,
    setShowColorMenu,
    adjustedX,
    adjustedY,
  } = useNodeContextMenu({ isOpen, position, onClose });

  if (!isOpen) return null;

  return (
    // sm:hidden — 데스크탑에서는 기존 우클릭 메뉴 사용
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('contextMenu.ariaLabel')}
      style={{
        position: 'fixed',
        left: adjustedX,
        top: adjustedY,
        zIndex: 9999,
      }}
      className={cn(
        'sm:hidden',
        'w-48 overflow-hidden rounded-2xl',
        'border border-[var(--glass-border)]',
        'bg-[var(--glass-bg-popup)] backdrop-blur-xl',
        'shadow-xl',
        'animate-in fade-in zoom-in-95 duration-150',
      )}
    >
      {showColorMenu ? (
        <ColorSubMenu
          currentColor={currentColor}
          onSelect={(color) => {
            onAction({ type: 'color-change', color });
            onClose();
          }}
          onBack={() => setShowColorMenu(false)}
        />
      ) : showConvertMenu ? (
        <ConvertSubMenu
          currentNodeType={currentNodeType}
          onSelect={(newType) => {
            onAction({ type: 'convert', newType });
            onClose();
          }}
          onBack={() => setShowConvertMenu(false)}
        />
      ) : (
        <>
          <NodeMenuItem
            icon={<Copy className="h-4 w-4" />}
            label={t('contextMenu.copy')}
            onClick={() => { onAction('copy'); onClose(); }}
          />
          <NodeMenuItem
            icon={<CopyPlus className="h-4 w-4" />}
            label={t('contextMenu.duplicate')}
            onClick={() => { onAction('duplicate'); onClose(); }}
          />

          <MenuDivider />

          <NodeMenuItem
            icon={<RefreshCw className="h-4 w-4" />}
            label={t('contextMenu.convertType')}
            trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}
            onClick={() => setShowConvertMenu(true)}
          />
          <NodeMenuItem
            icon={<Palette className="h-4 w-4" />}
            label={t('contextMenu.changeColor')}
            trailingIcon={<ChevronRight className="h-3.5 w-3.5" />}
            onClick={() => setShowColorMenu(true)}
          />

          <MenuDivider />

          {/* #63: AI Vision analyze */}
          <NodeMenuItem
            icon={<Sparkles className="h-4 w-4 text-purple-500" />}
            label={t('contextMenu.aiAnalyze')}
            onClick={() => { onAction('ai-analyze'); onClose(); }}
          />

          <MenuDivider />

          <NodeMenuItem
            icon={<Trash2 className="h-4 w-4" />}
            label={t('contextMenu.delete')}
            onClick={() => { onAction('delete'); onClose(); }}
            danger
          />
        </>
      )}
    </div>
  );
});

export default NodeContextMenu;
