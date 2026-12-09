/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * useDraggable — #986 패널/모달 드래그 이동 공통 훅
 *
 * mousedown/mousemove/mouseup 기반으로 요소를 드래그 이동.
 * 화면 boundary 밖으로 나가지 않도록 제한.
 *
 * 사용법:
 *   const { offset, handleProps, isDragging } = useDraggable();
 *   <div style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}>
 *     <div {...handleProps} className="cursor-grab" />  ← 핸들바 영역
 *   </div>
 */
import { useCallback, useRef, useState, useEffect } from 'react';

interface DragOffset {
  x: number;
  y: number;
}

interface UseDraggableOptions {
  /** 드래그 가능 여부 (기본: true) */
  enabled?: boolean;
}

export function useDraggable(options: UseDraggableOptions = {}) {
  const { enabled = true } = options;
  const [offset, setOffset] = useState<DragOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const startPos = useRef<DragOffset>({ x: 0, y: 0 });
  const startOffset = useRef<DragOffset>({ x: 0, y: 0 });
  const containerRef = useRef<HTMLElement | null>(null);

  const onMouseMove = useCallback((e: MouseEvent) => {
    const dx = e.clientX - startPos.current.x;
    const dy = e.clientY - startPos.current.y;

    let newX = startOffset.current.x + dx;
    let newY = startOffset.current.y + dy;

    // Boundary: 패널이 화면 밖으로 나가지 않도록 제한
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      // 현재 transform 전의 원래 위치 = rect 위치 - 현재 offset
      const origLeft = rect.left - startOffset.current.x;
      const origTop = rect.top - startOffset.current.y;
      const w = rect.width;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // 최소 40px는 화면 안에 남아있어야 함
      const margin = 40;
      const minX = -(origLeft + w - margin);
      const maxX = vw - origLeft - margin;
      const minY = -origTop;
      const maxY = vh - origTop - margin;

      newX = Math.max(minX, Math.min(maxX, newX));
      newY = Math.max(minY, Math.min(maxY, newY));
    }

    setOffset({ x: newX, y: newY });
  }, []);

  const onMouseUp = useCallback(() => {
    setIsDragging(false);
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, [onMouseMove]);

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (!enabled) return;
      // 버튼 클릭은 드래그로 처리하지 않음
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();

      startPos.current = { x: e.clientX, y: e.clientY };
      startOffset.current = { ...offset };
      setIsDragging(true);

      // 드래그 중 텍스트 선택 방지
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    },
    [enabled, offset, onMouseMove, onMouseUp],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [onMouseMove, onMouseUp]);

  /** 드래그 가능한 컨테이너에 ref로 연결 */
  const setContainerRef = useCallback((el: HTMLElement | null) => {
    containerRef.current = el;
  }, []);

  /** 드래그 핸들(헤더 영역)에 spread할 props */
  const handleProps = {
    onMouseDown,
    style: { cursor: enabled ? (isDragging ? 'grabbing' : 'grab') : undefined } as React.CSSProperties,
  };

  return { offset, handleProps, isDragging, setContainerRef };
}

/**
 * DragHandle — 드래그 핸들바 pill UI
 * 패널/모달 헤더 상단에 배치하여 드래그 가능함을 시각적으로 표시.
 */
export function DragHandle() {
  return (
    // Hidden on mobile — MobileSheetContent provides its own grip bar
    <div className="hidden md:flex justify-center pb-1 pt-2" aria-hidden>
      <div className="h-1 w-8 rounded-full bg-[var(--color-border-strong)] opacity-60 transition-opacity hover:opacity-100" />
    </div>
  );
}
