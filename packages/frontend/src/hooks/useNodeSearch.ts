/**
 * useNodeSearch — #1209 MVVM ViewModel
 *
 * NodeSearch 컴포넌트의 비즈니스 로직 캡슐화:
 * - query / replaceText / showReplace / currentIndex 상태
 * - canvasStore 노드 검색 (text/label/content) → matches
 * - DOM 하이라이트 부수효과 (.react-flow__node opacity / classList)
 * - prev/next 네비게이션 + setCenter 카메라 이동
 * - replace / replace all (regex escape 포함)
 * - 키보드 단축키 (ESC/Enter/↑↓)
 * - 입력 ref + open 시 자동 focus
 *
 * View(NodeSearch.tsx) 는 이 훅 결과만 소비.
 */

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { useReactFlow } from '@xyflow/react';

import { useCanvasStore } from '@/store/canvasStore';
import type { CanvasNode } from '@/types';

/** Replace text in a node's text/label/content fields (case-insensitive, all occurrences) */
export function replaceInNodeData(
  data: Record<string, unknown>,
  search: string,
  replacement: string,
): Record<string, unknown> {
  const updated = { ...data };
  const q = search.toLowerCase();
  for (const key of ['text', 'label', 'content'] as const) {
    const val = updated[key];
    if (typeof val === 'string' && val.toLowerCase().includes(q)) {
      updated[key] = val.replace(
        new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
        replacement,
      );
    }
  }
  return updated;
}

export interface UseNodeSearchOptions {
  isOpen: boolean;
  onClose: () => void;
}

export interface UseNodeSearchResult {
  query: string;
  setQuery: (v: string) => void;
  replaceText: string;
  setReplaceText: (v: string) => void;
  showReplace: boolean;
  toggleShowReplace: () => void;

  matches: CanvasNode[];
  currentIndex: number;

  inputRef: RefObject<HTMLInputElement>;

  goNext: () => void;
  goPrev: () => void;
  handleReplace: () => void;
  handleReplaceAll: () => void;
  handleKeyDown: (e: KeyboardEvent) => void;
}

export function useNodeSearch({ isOpen, onClose }: UseNodeSearchOptions): UseNodeSearchResult {
  const [query, setQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { setCenter } = useReactFlow();

  const nodes = useCanvasStore((s) => s.nodes);
  const updateNode = useCanvasStore((s) => s.updateNode);

  // Real-time search: filter nodes by text + label + content
  const matches = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return nodes.filter((n) => {
      const text = (n.data?.text ?? '').toLowerCase();
      const label = (n.data?.label ?? '').toLowerCase();
      const content = (n.data?.content ?? '').toLowerCase();
      return text.includes(q) || label.includes(q) || content.includes(q);
    });
  }, [nodes, query]);

  // Reset index when matches change
  useEffect(() => {
    setCurrentIndex(0);
  }, [matches.length]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setCurrentIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Apply highlight classes to matching/non-matching nodes
  useEffect(() => {
    if (!isOpen) {
      document.querySelectorAll('.react-flow__node').forEach((el) => {
        (el as HTMLElement).style.opacity = '';
        el.classList.remove('node-search-match', 'node-search-current');
      });
      return;
    }

    const matchIds = new Set(matches.map((m) => m.id));
    const currentMatch = matches[currentIndex];

    document.querySelectorAll('.react-flow__node').forEach((el) => {
      const nodeId = (el as HTMLElement).dataset.id;
      el.classList.remove('node-search-match', 'node-search-current');

      if (!query.trim()) {
        (el as HTMLElement).style.opacity = '';
        return;
      }

      if (nodeId && matchIds.has(nodeId)) {
        (el as HTMLElement).style.opacity = '1';
        el.classList.add('node-search-match');
        if (currentMatch && nodeId === currentMatch.id) {
          el.classList.add('node-search-current');
        }
      } else {
        (el as HTMLElement).style.opacity = '0.3';
      }
    });
  }, [isOpen, matches, currentIndex, query]);

  // Navigate to current match
  const navigateToMatch = useCallback(
    (index: number) => {
      const match = matches[index];
      if (!match) return;
      setCenter(
        match.position.x + (match.width ?? 200) / 2,
        match.position.y + (match.height ?? 80) / 2,
        { duration: 300, zoom: 1.2 },
      );
    },
    [matches, setCenter],
  );

  const goNext = useCallback(() => {
    if (matches.length === 0) return;
    const next = (currentIndex + 1) % matches.length;
    setCurrentIndex(next);
    navigateToMatch(next);
  }, [currentIndex, matches.length, navigateToMatch]);

  const goPrev = useCallback(() => {
    if (matches.length === 0) return;
    const prev = (currentIndex - 1 + matches.length) % matches.length;
    setCurrentIndex(prev);
    navigateToMatch(prev);
  }, [currentIndex, matches.length, navigateToMatch]);

  const handleReplace = useCallback(() => {
    const match = matches[currentIndex];
    if (!match || !query.trim()) return;
    const newData = replaceInNodeData(
      match.data as unknown as Record<string, unknown>,
      query,
      replaceText,
    );
    updateNode(match.id, { data: { ...match.data, ...newData } });
    if (currentIndex >= matches.length - 1) {
      setCurrentIndex(Math.max(0, matches.length - 2));
    }
  }, [matches, currentIndex, query, replaceText, updateNode]);

  const handleReplaceAll = useCallback(() => {
    if (!query.trim()) return;
    for (const match of matches) {
      const newData = replaceInNodeData(
        match.data as unknown as Record<string, unknown>,
        query,
        replaceText,
      );
      updateNode(match.id, { data: { ...match.data, ...newData } });
    }
  }, [matches, query, replaceText, updateNode]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          goPrev();
        } else {
          goNext();
        }
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      }
      e.stopPropagation();
    },
    [onClose, goNext, goPrev],
  );

  const toggleShowReplace = useCallback(() => setShowReplace((v) => !v), []);

  return {
    query,
    setQuery,
    replaceText,
    setReplaceText,
    showReplace,
    toggleShowReplace,
    matches,
    currentIndex,
    inputRef,
    goNext,
    goPrev,
    handleReplace,
    handleReplaceAll,
    handleKeyDown,
  };
}
