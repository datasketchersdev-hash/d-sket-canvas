/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * VirtualList Component
 * Sprint 10: Virtual scrolling for large data sets
 *
 * Uses a simple virtualization approach without external dependencies.
 * For production with very large lists, consider @tanstack/react-virtual or react-window.
 */

import type React from 'react';
import {
  useState,
  useRef,
  useCallback,
  useEffect,
  useMemo,
  memo,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { cn } from '@/lib/utils';

/**
 * Props for the VirtualList component
 */
interface VirtualListProps<T> {
  /** Array of items to render */
  items: T[];
  /** Height of each item (can be a number or a function for variable heights) */
  itemHeight: number | ((item: T, index: number) => number);
  /** Height of the container */
  containerHeight: number;
  /** Number of items to render outside the visible area (overscan) */
  overscan?: number;
  /** Render function for each item */
  renderItem: (item: T, index: number, style: CSSProperties) => ReactNode;
  /** Optional class name for the container */
  className?: string;
  /** Optional class name for the inner content */
  contentClassName?: string;
  /** Key extractor function */
  getItemKey?: (item: T, index: number) => string | number;
  /** Gap between items */
  gap?: number;
  /** Callback when scroll position changes */
  onScroll?: (scrollTop: number) => void;
  /** Initial scroll position */
  initialScrollTop?: number;
  /** Enable smooth scrolling */
  smoothScroll?: boolean;
}

/**
 * Calculate item heights and positions
 */
function calculateItemPositions<T>(
  items: T[],
  itemHeight: number | ((item: T, index: number) => number),
  gap: number
): { heights: number[]; positions: number[]; totalHeight: number } {
  const heights: number[] = [];
  const positions: number[] = [];
  let currentPosition = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item === undefined) continue;
    const height = typeof itemHeight === 'function' ? itemHeight(item, i) : itemHeight;
    heights.push(height);
    positions.push(currentPosition);
    currentPosition += height + gap;
  }

  return {
    heights,
    positions,
    totalHeight: currentPosition > 0 ? currentPosition - gap : 0,
  };
}

/**
 * Find the range of visible items
 */
function findVisibleRange(
  positions: number[],
  heights: number[],
  scrollTop: number,
  containerHeight: number,
  overscan: number
): { start: number; end: number } {
  const itemCount = positions.length;
  if (itemCount === 0) return { start: 0, end: 0 };

  // Binary search to find the first visible item
  let start = 0;
  let end = itemCount - 1;

  while (start <= end) {
    const mid = Math.floor((start + end) / 2);
    const positionMid = positions[mid] ?? 0;
    const heightMid = heights[mid] ?? 0;
    const itemEnd = positionMid + heightMid;

    if (itemEnd < scrollTop) {
      start = mid + 1;
    } else {
      end = mid - 1;
    }
  }

  const firstVisible = Math.max(0, start - overscan);

  // Find the last visible item
  const viewportEnd = scrollTop + containerHeight;
  start = firstVisible;
  end = itemCount - 1;

  while (start <= end) {
    const mid = Math.floor((start + end) / 2);
    const itemStart = positions[mid] ?? 0;

    if (itemStart > viewportEnd) {
      end = mid - 1;
    } else {
      start = mid + 1;
    }
  }

  const lastVisible = Math.min(itemCount - 1, end + overscan);

  return { start: firstVisible, end: lastVisible };
}

/**
 * VirtualList - Efficient rendering of large lists with virtualization
 */
function VirtualListComponent<T>({
  items,
  itemHeight,
  containerHeight,
  overscan = 3,
  renderItem,
  className,
  contentClassName,
  getItemKey,
  gap = 0,
  onScroll,
  initialScrollTop = 0,
  smoothScroll = false,
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(initialScrollTop);

  // Calculate item positions
  const { heights, positions, totalHeight } = useMemo(
    () => calculateItemPositions(items, itemHeight, gap),
    [items, itemHeight, gap]
  );

  // Find visible range
  const { start, end } = useMemo(
    () => findVisibleRange(positions, heights, scrollTop, containerHeight, overscan),
    [positions, heights, scrollTop, containerHeight, overscan]
  );

  // Handle scroll
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const newScrollTop = e.currentTarget.scrollTop;
      setScrollTop(newScrollTop);
      onScroll?.(newScrollTop);
    },
    [onScroll]
  );

  // Set initial scroll position
  useEffect(() => {
    if (containerRef.current && initialScrollTop > 0) {
      containerRef.current.scrollTop = initialScrollTop;
    }
  }, [initialScrollTop]);

  // Render visible items
  const visibleItems = useMemo(() => {
    const rendered: ReactNode[] = [];

    for (let i = start; i <= end && i < items.length; i++) {
      const item = items[i];
      if (item === undefined) continue;
      const key = getItemKey ? getItemKey(item, i) : i;
      const style: CSSProperties = {
        position: 'absolute',
        top: positions[i] ?? 0,
        left: 0,
        right: 0,
        height: heights[i] ?? 0,
      };

      rendered.push(
        <div key={key} style={style}>
          {renderItem(item, i, style)}
        </div>
      );
    }

    return rendered;
  }, [items, start, end, positions, heights, getItemKey, renderItem]);

  // Container style
  const containerStyle = useMemo<CSSProperties>(
    () => ({
      height: containerHeight,
      overflow: 'auto',
      scrollBehavior: smoothScroll ? 'smooth' : 'auto',
    }),
    [containerHeight, smoothScroll]
  );

  // Content style
  const contentStyle = useMemo<CSSProperties>(
    () => ({
      position: 'relative',
      height: totalHeight,
      width: '100%',
    }),
    [totalHeight]
  );

  return (
    <div
      ref={containerRef}
      className={cn('virtual-list-container', className)}
      style={containerStyle}
      onScroll={handleScroll}
    >
      <div className={cn('virtual-list-content', contentClassName)} style={contentStyle}>
        {visibleItems}
      </div>
    </div>
  );
}

/**
 * Memoized VirtualList component
 */
export const VirtualList = memo(VirtualListComponent) as typeof VirtualListComponent;

export default VirtualList;

/**
 * Hook to get the visible items range
 */
export function useVisibleRange<T>(
  items: T[],
  itemHeight: number,
  containerHeight: number,
  scrollTop: number,
  overscan: number = 3
): { start: number; end: number; visibleCount: number } {
  return useMemo(() => {
    const itemCount = items.length;
    if (itemCount === 0) return { start: 0, end: 0, visibleCount: 0 };

    const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
    const visibleCount = Math.ceil(containerHeight / itemHeight) + 2 * overscan;
    const end = Math.min(itemCount - 1, start + visibleCount);

    return { start, end, visibleCount: end - start + 1 };
  }, [items.length, itemHeight, containerHeight, scrollTop, overscan]);
}

/**
 * VirtualGrid component for grid layouts
 */
interface VirtualGridProps<T> {
  items: T[];
  itemWidth: number;
  itemHeight: number;
  containerWidth: number;
  containerHeight: number;
  overscan?: number;
  renderItem: (item: T, index: number, style: CSSProperties) => ReactNode;
  className?: string;
  getItemKey?: (item: T, index: number) => string | number;
  gap?: number;
}

function VirtualGridComponent<T>({
  items,
  itemWidth,
  itemHeight,
  containerWidth,
  containerHeight,
  overscan = 2,
  renderItem,
  className,
  getItemKey,
  gap = 0,
}: VirtualGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  // Calculate columns
  const columns = useMemo(
    () => Math.max(1, Math.floor((containerWidth + gap) / (itemWidth + gap))),
    [containerWidth, itemWidth, gap]
  );

  // Calculate rows
  const rows = useMemo(() => Math.ceil(items.length / columns), [items.length, columns]);

  // Total height
  const totalHeight = useMemo(
    () => rows * itemHeight + (rows - 1) * gap,
    [rows, itemHeight, gap]
  );

  // Visible rows
  const { startRow, endRow } = useMemo(() => {
    const startRow = Math.max(0, Math.floor(scrollTop / (itemHeight + gap)) - overscan);
    const visibleRows = Math.ceil(containerHeight / (itemHeight + gap)) + 2 * overscan;
    const endRow = Math.min(rows - 1, startRow + visibleRows);
    return { startRow, endRow };
  }, [scrollTop, itemHeight, gap, containerHeight, rows, overscan]);

  // Handle scroll
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Render visible items
  const visibleItems = useMemo(() => {
    const rendered: ReactNode[] = [];

    for (let row = startRow; row <= endRow; row++) {
      for (let col = 0; col < columns; col++) {
        const index = row * columns + col;
        if (index >= items.length) break;

        const item = items[index];
        if (item === undefined) continue;
        const key = getItemKey ? getItemKey(item, index) : index;
        const style: CSSProperties = {
          position: 'absolute',
          top: row * (itemHeight + gap),
          left: col * (itemWidth + gap),
          width: itemWidth,
          height: itemHeight,
        };

        rendered.push(
          <div key={key} style={style}>
            {renderItem(item, index, style)}
          </div>
        );
      }
    }

    return rendered;
  }, [items, startRow, endRow, columns, itemWidth, itemHeight, gap, getItemKey, renderItem]);

  return (
    <div
      ref={containerRef}
      className={cn('virtual-grid-container overflow-auto', className)}
      style={{ height: containerHeight }}
      onScroll={handleScroll}
    >
      <div className="relative w-full" style={{ height: totalHeight }}>
        {visibleItems}
      </div>
    </div>
  );
}

export const VirtualGrid = memo(VirtualGridComponent) as typeof VirtualGridComponent;
