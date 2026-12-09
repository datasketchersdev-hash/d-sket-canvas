/**
 * History Entry Component
 * Individual history item display
 */

import { useCallback, useState } from 'react';
import { RotateCcw, Eye, ChevronDown, ChevronRight } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Avatar, AvatarFallback, getInitials } from '@d-sket/design-system';
import { OperationIcon, getOperationDisplayLabel } from './OperationIcon';
import type { HistoryEntry as HistoryEntryType } from '@/types/history';
import { cn, formatRelativeTime } from '@/lib/utils';

interface HistoryEntryProps {
  entry: HistoryEntryType;
  isCurrent: boolean;
  isActive?: boolean;
  showUserInfo?: boolean;
  onRestore?: () => void;
  onPreview?: () => void;
  onClick?: () => void;
}

/**
 * History Entry Item component
 * Displays a single history entry with details and actions
 */
export function HistoryEntryItem({
  entry,
  isCurrent,
  isActive = false,
  showUserInfo = false,
  onRestore,
  onPreview,
  onClick,
}: HistoryEntryProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const handleToggleExpand = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded(!isExpanded);
  }, [isExpanded]);

  const handleRestore = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onRestore?.();
  }, [onRestore]);

  const handlePreview = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onPreview?.();
  }, [onPreview]);

  const hasDetails = entry.data.affectedIds && entry.data.affectedIds.length > 0;

  return (
    <div
      className={cn(
        'group relative rounded-lg border transition-all duration-200',
        'hover:border-primary-300 dark:hover:border-primary-700',
        isCurrent
          ? 'border-primary-500 bg-primary-50 dark:bg-primary-950/30'
          : 'border-transparent hover:bg-[var(--color-hover)]',
        isActive && 'ring-2 ring-primary-500 ring-offset-1',
        onClick && 'cursor-pointer'
      )}
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="flex items-start gap-3 p-3">
        {/* Operation Icon */}
        <OperationIcon type={entry.type} size="md" />

        {/* Content */}
        <div className="min-w-0 flex-1">
          {/* Header row */}
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm text-[var(--color-text-primary)]">
              {getOperationDisplayLabel(entry.type)}
            </span>
            {isCurrent && (
              <span className="px-1.5 py-0.5 text-xs font-medium rounded bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300">
                Current
              </span>
            )}
          </div>

          {/* Description */}
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5 line-clamp-2">
            {entry.description}
          </p>

          {/* Meta info */}
          <div className="flex items-center gap-2 mt-2 text-xs text-[var(--color-text-tertiary)]">
            {showUserInfo && (
              <>
                <Avatar size="xs" className="w-4 h-4">
                  <AvatarFallback className="text-[8px]">
                    {getInitials(entry.userName)}
                  </AvatarFallback>
                </Avatar>
                <span>{entry.userName}</span>
                <span className="text-[var(--color-border)]">|</span>
              </>
            )}
            <span>{formatRelativeTime(new Date(entry.timestamp))}</span>
            <span className="text-[var(--color-border)]">|</span>
            <span>v{entry.canvasVersion}</span>
          </div>

          {/* Expandable details */}
          {hasDetails && isExpanded && (
            <div className="mt-2 p-2 bg-[var(--color-surface-elevated)] rounded text-xs">
              <p className="text-[var(--color-text-secondary)] mb-1">
                Affected items:
              </p>
              <div className="flex flex-wrap gap-1">
                {entry.data.affectedIds?.map((id) => (
                  <span
                    key={id}
                    className="px-1.5 py-0.5 bg-[var(--color-background)] rounded font-mono text-[var(--color-text-tertiary)]"
                  >
                    {id.slice(0, 8)}...
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div
          className={cn(
            'flex items-center gap-1 transition-opacity duration-200',
            isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
          )}
        >
          {hasDetails && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleToggleExpand}
              title={isExpanded ? 'Hide details' : 'Show details'}
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </Button>
          )}

          {onPreview && !isCurrent && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handlePreview}
              title="Preview this version"
            >
              <Eye className="w-4 h-4" />
            </Button>
          )}

          {onRestore && !isCurrent && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleRestore}
              title="Restore to this version"
            >
              <RotateCcw className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact version of history entry for dropdown menus
 */
interface CompactHistoryEntryProps {
  entry: HistoryEntryType;
  onClick?: () => void;
}

export function CompactHistoryEntry({ entry, onClick }: CompactHistoryEntryProps) {
  return (
    <button
      className={cn(
        'w-full flex items-center gap-2 px-3 py-2 text-left',
        'hover:bg-[var(--color-hover)] transition-colors duration-150',
        'focus:outline-none focus:bg-[var(--color-hover)]'
      )}
      onClick={onClick}
    >
      <OperationIcon type={entry.type} size="sm" showBackground={false} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-[var(--color-text-primary)] truncate">
          {entry.description}
        </p>
        <p className="text-xs text-[var(--color-text-tertiary)]">
          {formatRelativeTime(new Date(entry.timestamp))}
        </p>
      </div>
    </button>
  );
}

export default HistoryEntryItem;
