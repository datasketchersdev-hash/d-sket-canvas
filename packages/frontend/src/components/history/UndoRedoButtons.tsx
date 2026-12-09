/**
 * Undo/Redo Buttons Component
 * Enhanced undo/redo controls with dropdown history.
 *
 * MVVM: store/액션은 useUndoRedoVM에 흡수. View는 dropdown UI 상태만.
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { Undo2, Redo2, ChevronDown } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { CompactHistoryEntry } from './HistoryEntry';
import { useUndoRedoVM } from '@/hooks/mvvm/useUndoRedoVM';
import { cn } from '@/lib/utils';

interface UndoRedoButtonsProps {
  /** Callback when undo is triggered */
  onUndo?: () => void;
  /** Callback when redo is triggered */
  onRedo?: () => void;
  /** Show dropdown menus for recent history */
  showDropdown?: boolean;
  /** Maximum items to show in dropdown */
  maxDropdownItems?: number;
  /** Additional class name */
  className?: string;
}

/**
 * Undo/Redo Buttons component
 * Provides enhanced undo/redo controls with tooltips and optional dropdown history
 */
export function UndoRedoButtons({
  onUndo,
  onRedo,
  showDropdown = true,
  maxDropdownItems = 10,
  className,
}: UndoRedoButtonsProps) {
  const vm = useUndoRedoVM({ onUndo, onRedo, maxDropdownItems });

  const [showUndoDropdown, setShowUndoDropdown] = useState(false);
  const [showRedoDropdown, setShowRedoDropdown] = useState(false);
  const undoDropdownRef = useRef<HTMLDivElement>(null);
  const redoDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (undoDropdownRef.current && !undoDropdownRef.current.contains(event.target as Node)) {
        setShowUndoDropdown(false);
      }
      if (redoDropdownRef.current && !redoDropdownRef.current.contains(event.target as Node)) {
        setShowRedoDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleUndoClick = useCallback(() => {
    vm.handleUndo();
    setShowUndoDropdown(false);
  }, [vm]);

  const handleRedoClick = useCallback(() => {
    vm.handleRedo();
    setShowRedoDropdown(false);
  }, [vm]);

  const handleUndoMultiClick = useCallback(
    (count: number) => {
      vm.handleUndoMultiple(count);
      setShowUndoDropdown(false);
    },
    [vm],
  );

  const handleRedoMultiClick = useCallback(
    (count: number) => {
      vm.handleRedoMultiple(count);
      setShowRedoDropdown(false);
    },
    [vm],
  );

  return (
    <div className={cn('flex items-center gap-1', className)}>
      {/* Undo Button */}
      <div className="relative" ref={undoDropdownRef}>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleUndoClick}
            disabled={!vm.canUndo}
            title={
              vm.undoDescription
                ? `Undo: ${vm.undoDescription} (Ctrl+Z)`
                : 'Nothing to undo (Ctrl+Z)'
            }
          >
            <Undo2 className="h-4 w-4" />
          </Button>

          {showDropdown && vm.recentUndoItems.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="w-4 -ml-1 px-0"
              onClick={() => setShowUndoDropdown(!showUndoDropdown)}
              disabled={!vm.canUndo}
            >
              <ChevronDown className="h-3 w-3" />
            </Button>
          )}
        </div>

        {/* Undo Dropdown */}
        {showUndoDropdown && vm.recentUndoItems.length > 0 && (
          <div
            className={cn(
              'absolute top-full left-0 mt-1 z-50',
              'w-64 max-h-80 overflow-y-auto',
              'bg-[var(--color-surface)] rounded-lg shadow-lg',
              'border border-[var(--color-border)]',
              'py-1'
            )}
          >
            <div className="px-3 py-2 border-b border-[var(--color-border)]">
              <p className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">
                Undo History
              </p>
            </div>
            {vm.recentUndoItems.map((entry, index) => (
              <CompactHistoryEntry
                key={entry.id}
                entry={entry}
                onClick={() => handleUndoMultiClick(index + 1)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Redo Button */}
      <div className="relative" ref={redoDropdownRef}>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleRedoClick}
            disabled={!vm.canRedo}
            title={
              vm.redoDescription
                ? `Redo: ${vm.redoDescription} (Ctrl+Y)`
                : 'Nothing to redo (Ctrl+Y)'
            }
          >
            <Redo2 className="h-4 w-4" />
          </Button>

          {showDropdown && vm.recentRedoItems.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="w-4 -ml-1 px-0"
              onClick={() => setShowRedoDropdown(!showRedoDropdown)}
              disabled={!vm.canRedo}
            >
              <ChevronDown className="h-3 w-3" />
            </Button>
          )}
        </div>

        {/* Redo Dropdown */}
        {showRedoDropdown && vm.recentRedoItems.length > 0 && (
          <div
            className={cn(
              'absolute top-full left-0 mt-1 z-50',
              'w-64 max-h-80 overflow-y-auto',
              'bg-[var(--color-surface)] rounded-lg shadow-lg',
              'border border-[var(--color-border)]',
              'py-1'
            )}
          >
            <div className="px-3 py-2 border-b border-[var(--color-border)]">
              <p className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">
                Redo History
              </p>
            </div>
            {vm.recentRedoItems.map((entry, index) => (
              <CompactHistoryEntry
                key={entry.id}
                entry={entry}
                onClick={() => handleRedoMultiClick(index + 1)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Simplified version without dropdown
 */
export function UndoRedoButtonsSimple({
  onUndo,
  onRedo,
  className,
}: Pick<UndoRedoButtonsProps, 'onUndo' | 'onRedo' | 'className'>) {
  return (
    <UndoRedoButtons onUndo={onUndo} onRedo={onRedo} showDropdown={false} className={className} />
  );
}

export default UndoRedoButtons;
