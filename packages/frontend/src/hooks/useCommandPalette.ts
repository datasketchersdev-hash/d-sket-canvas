/**
 * useCommandPalette — #1226 MVVM ViewModel
 *
 * CommandPalette 컴포넌트의 비즈니스 로직:
 * - search / recentIds 상태
 * - 팔레트 열릴 때 초기화 + 포커스 (useEffect)
 * - runAction (최근 사용 기록 + onClose 호출)
 * - nodeActions / aiActions / fileActions / toolActions / canvasActions 파생
 * - allActions / recentActions / groupedActions 파생
 * - handleFilter (한국어 + 영어 검색)
 * - isMobile 분기
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Sparkles,
  FileDown,
  FileUp,
  Settings,
  Share2,
  History,
  Save,
  LayoutTemplate,
  Home,
  Maximize2,
  Grid3X3,
  MessageCircle,
  Undo2,
  Redo2,
  Plus,
  List,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { CanvasNodeType } from '@/types';
import { useNodeTypes } from '@/contexts/NodeTypesContext';
import { NODE_COMMAND_ICONS, NODE_TYPE_TO_COMMAND_KEY } from '@/data/nodeTypes';
import { useIsMobile } from '@/hooks/useIsMobile';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CommandAction {
  id: string;
  /** 검색용 한국어 레이블 */
  label: string;
  /** 검색용 영어 레이블 */
  labelEn: string;
  icon: LucideIcon;
  category: string;
  /** 표시용 단축키 */
  shortcut?: string;
  action: () => void;
}

// ─── localStorage helpers ────────────────────────────────────────────────────

const RECENT_KEY = 'cmd-palette-recent';
const MAX_RECENT = 5;

function getRecentIds(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
}

function recordRecent(id: string) {
  try {
    const prev = getRecentIds().filter((v) => v !== id);
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...prev].slice(0, MAX_RECENT)));
  } catch {
    // localStorage unavailable
  }
}

// ─── Hook options ─────────────────────────────────────────────────────────────

export interface UseCommandPaletteOptions {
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
  onNewCanvas?: () => void;
  onFitView?: () => void;
  onToggleGrid?: () => void;
  onToggleComment?: () => void;
  onToggleOutline?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

export interface UseCommandPaletteResult {
  search: string;
  setSearch: (value: string) => void;
  recentActions: CommandAction[];
  groupedActions: Record<string, CommandAction[]>;
  runAction: (action: CommandAction) => void;
  handleFilter: (value: string, search: string) => number;
  inputRef: React.RefObject<HTMLInputElement>;
  isMobile: boolean;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useCommandPalette({
  isOpen,
  onClose,
  onAddNode,
  onOpenAI,
  onOpenExport,
  onOpenImport,
  onOpenSettings,
  onOpenShare,
  onOpenHistory,
  onSave,
  onNewCanvas,
  onFitView,
  onToggleGrid,
  onToggleComment,
  onToggleOutline,
  onUndo,
  onRedo,
}: UseCommandPaletteOptions): UseCommandPaletteResult {
  const { t } = useTranslation('canvas');
  const { defaultNodeConfig } = useNodeTypes();
  const isMobile = useIsMobile();
  const [search, setSearch] = useState('');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // 팔레트 열릴 때 최근 사용 목록 로드 + 검색어 초기화
  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setRecentIds(getRecentIds());
      // 다음 프레임에서 포커스 (Portal 렌더링 타이밍)
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  // 액션 실행 후 팔레트 닫기 + 최근 사용 기록
  const runAction = useCallback(
    (action: CommandAction) => {
      recordRecent(action.id);
      setRecentIds(getRecentIds());
      onClose();
      action.action();
    },
    [onClose],
  );

  // 노드 추가 액션 목록
  const nodeActions = useMemo<CommandAction[]>(() => {
    return (Object.keys(defaultNodeConfig) as CanvasNodeType[]).map((type) => {
      const Icon = NODE_COMMAND_ICONS[type] ?? FileText;
      const i18nKey = NODE_TYPE_TO_COMMAND_KEY[type];
      const label = i18nKey
        ? t(`commandPalette.nodes.${i18nKey}`)
        : `${type} 노드 추가`;
      return {
        id: `node:${type}`,
        label,
        labelEn: label,
        icon: Icon,
        category: t('commandPalette.categories.addNode'),
        action: () => onAddNode(type),
      };
    });
  }, [onAddNode, t, defaultNodeConfig]);

  // AI 액션
  const aiActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'ai:generate',
        label: t('commandPalette.actions.aiGenerate'),
        labelEn: t('commandPalette.actions.aiGenerate'),
        icon: Sparkles,
        category: t('commandPalette.categories.ai'),
        action: () => onOpenAI?.(),
      },
    ],
    [onOpenAI, t],
  );

  // 파일 액션
  const fileActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'file:export-png',
        label: t('commandPalette.actions.export'),
        labelEn: t('commandPalette.actions.export'),
        icon: FileDown,
        category: t('commandPalette.categories.file'),
        shortcut: '⌘E',
        action: () => onOpenExport?.(),
      },
      {
        id: 'file:import',
        label: t('commandPalette.actions.import'),
        labelEn: t('commandPalette.actions.import'),
        icon: FileUp,
        category: t('commandPalette.categories.file'),
        shortcut: '⌘I',
        action: () => onOpenImport?.(),
      },
      {
        id: 'file:save',
        label: t('commandPalette.actions.save'),
        labelEn: t('commandPalette.actions.save'),
        icon: Save,
        category: t('commandPalette.categories.file'),
        shortcut: '⌘S',
        action: () => onSave?.(),
      },
    ],
    [onOpenExport, onOpenImport, onSave, t],
  );

  // 도구 액션
  const toolActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'tool:settings',
        label: t('commandPalette.actions.settings'),
        labelEn: t('commandPalette.actions.settings'),
        icon: Settings,
        category: t('commandPalette.categories.tool'),
        action: () => onOpenSettings?.(),
      },
      {
        id: 'tool:share',
        label: t('commandPalette.actions.share'),
        labelEn: t('commandPalette.actions.share'),
        icon: Share2,
        category: t('commandPalette.categories.tool'),
        action: () => onOpenShare?.(),
      },
      {
        id: 'tool:history',
        label: t('commandPalette.actions.history'),
        labelEn: t('commandPalette.actions.history'),
        icon: History,
        category: t('commandPalette.categories.tool'),
        action: () => onOpenHistory?.(),
      },
      {
        id: 'tool:templates',
        label: t('commandPalette.actions.templates'),
        labelEn: t('commandPalette.actions.templates'),
        icon: LayoutTemplate,
        category: t('commandPalette.categories.tool'),
        action: () => {
          // 향후 템플릿 다이얼로그 연결
        },
      },
    ],
    [onOpenSettings, onOpenShare, onOpenHistory, t],
  );

  // 캔버스 액션 (보기/탐색)
  const canvasActions = useMemo<CommandAction[]>(
    () => [
      {
        id: 'canvas:new',
        label: t('commandPalette.actions.newCanvas'),
        labelEn: t('commandPalette.actions.newCanvas'),
        icon: Plus,
        category: t('commandPalette.categories.canvas'),
        action: () => onNewCanvas?.(),
      },
      {
        id: 'canvas:home',
        label: t('commandPalette.actions.goHome'),
        labelEn: t('commandPalette.actions.goHome'),
        icon: Home,
        category: t('commandPalette.categories.canvas'),
        action: () => onNewCanvas?.(),
      },
      {
        id: 'canvas:fit-view',
        label: t('commandPalette.actions.fitView'),
        labelEn: t('commandPalette.actions.fitView'),
        icon: Maximize2,
        category: t('commandPalette.categories.canvas'),
        action: () => onFitView?.(),
      },
      {
        id: 'canvas:toggle-grid',
        label: t('commandPalette.actions.toggleGrid'),
        labelEn: t('commandPalette.actions.toggleGrid'),
        icon: Grid3X3,
        category: t('commandPalette.categories.canvas'),
        action: () => onToggleGrid?.(),
      },
      {
        id: 'canvas:toggle-comment',
        label: t('commandPalette.actions.toggleComment'),
        labelEn: t('commandPalette.actions.toggleComment'),
        icon: MessageCircle,
        category: t('commandPalette.categories.canvas'),
        action: () => onToggleComment?.(),
      },
      {
        id: 'canvas:toggle-outline',
        label: 'Toggle Outline',
        labelEn: 'Toggle Outline',
        icon: List,
        category: t('commandPalette.categories.canvas'),
        action: () => onToggleOutline?.(),
      },
      {
        id: 'canvas:undo',
        label: t('commandPalette.actions.undo'),
        labelEn: t('commandPalette.actions.undo'),
        icon: Undo2,
        category: t('commandPalette.categories.canvas'),
        shortcut: '⌘Z',
        action: () => onUndo?.(),
      },
      {
        id: 'canvas:redo',
        label: t('commandPalette.actions.redo'),
        labelEn: t('commandPalette.actions.redo'),
        icon: Redo2,
        category: t('commandPalette.categories.canvas'),
        shortcut: '⌘Y',
        action: () => onRedo?.(),
      },
    ],
    [onNewCanvas, onFitView, onToggleGrid, onToggleComment, onToggleOutline, onUndo, onRedo, t],
  );

  // 모든 액션
  const allActions = useMemo(
    () => [...nodeActions, ...aiActions, ...fileActions, ...toolActions, ...canvasActions],
    [nodeActions, aiActions, fileActions, toolActions, canvasActions],
  );

  // 최근 사용 액션 목록
  const recentActions = useMemo(() => {
    return recentIds
      .map((id) => allActions.find((a) => a.id === id))
      .filter((a): a is CommandAction => a !== undefined);
  }, [recentIds, allActions]);

  // 카테고리별로 액션 그룹화 (캔버스 → AI → 파일 → 도구 → 노드 추가 순)
  const groupedActions = useMemo(() => {
    const groups: Record<string, CommandAction[]> = {};
    for (const action of [...canvasActions, ...aiActions, ...fileActions, ...toolActions, ...nodeActions]) {
      if (!groups[action.category]) groups[action.category] = [];
      (groups[action.category] as CommandAction[]).push(action);
    }
    return groups;
  }, [canvasActions, nodeActions, aiActions, fileActions, toolActions]);

  // cmdk filter: 한국어 + 영어 모두 매칭
  const handleFilter = useCallback(
    (value: string, _search: string): number => {
      const s = _search.toLowerCase();
      if (!s) return 1;
      const action = allActions.find((a) => a.id === value);
      if (!action) return 0;
      const inKo = action.label.toLowerCase().includes(s);
      const inEn = action.labelEn.toLowerCase().includes(s);
      const inCategory = action.category.toLowerCase().includes(s);
      return inKo || inEn || inCategory ? 1 : 0;
    },
    [allActions],
  );

  return {
    search,
    setSearch,
    recentActions,
    groupedActions,
    runAction,
    handleFilter,
    inputRef,
    isMobile,
  };
}
