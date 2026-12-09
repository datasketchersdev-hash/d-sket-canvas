import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import type React from 'react';

/**
 * HistoryEntry Component Tests
 *
 * Tests for individual history entry component including:
 * - Rendering entry data
 * - User information display
 * - Operation type icons
 * - Time formatting
 * - Interaction handling
 * - Selection state
 */

// Types
interface HistoryEntryData {
  id: string;
  operationType: string;
  operationData: Record<string, unknown>;
  previousData?: Record<string, unknown>;
  timestamp: number;
  userId: string;
  userName: string;
  userAvatar?: string;
  version: number;
}

interface HistoryEntryProps {
  entry: HistoryEntryData;
  isSelected?: boolean;
  isPreview?: boolean;
  onClick?: (entry: HistoryEntryData) => void;
  onDoubleClick?: (entry: HistoryEntryData) => void;
  onRestore?: (entry: HistoryEntryData) => void;
  showDetails?: boolean;
}

// Operation icons map (SVG path data)
const operationIcons: Record<string, string> = {
  'node:create': 'M12 5v14M5 12h14',
  'node:update': 'M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7',
  'node:delete': 'M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16',
  'node:move': 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3',
  'edge:create': 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9',
  'edge:delete': 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9',
  'canvas:update': 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z',
  restore: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8m0-4v4h4',
};

// Mock HistoryEntry component
const HistoryEntry: React.FC<HistoryEntryProps> = ({
  entry,
  isSelected = false,
  isPreview = false,
  onClick,
  onDoubleClick,
  onRestore,
  showDetails = false,
}) => {
  const getOperationLabel = (type: string): string => {
    const labels: Record<string, string> = {
      'node:create': 'Created node',
      'node:update': 'Updated node',
      'node:delete': 'Deleted node',
      'node:move': 'Moved node',
      'edge:create': 'Created connection',
      'edge:update': 'Updated connection',
      'edge:delete': 'Deleted connection',
      'canvas:update': 'Updated canvas settings',
      restore: 'Restored to version',
    };
    return labels[type] || type;
  };

  const getOperationColor = (type: string): string => {
    const colors: Record<string, string> = {
      'node:create': 'text-green-600 bg-green-50',
      'node:update': 'text-blue-600 bg-blue-50',
      'node:delete': 'text-red-600 bg-red-50',
      'node:move': 'text-purple-600 bg-purple-50',
      'edge:create': 'text-teal-600 bg-teal-50',
      'edge:delete': 'text-orange-600 bg-orange-50',
      'canvas:update': 'text-gray-600 bg-gray-50',
      restore: 'text-indigo-600 bg-indigo-50',
    };
    return colors[type] || 'text-gray-600 bg-gray-50';
  };

  const formatTime = (timestamp: number): string => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString();
  };

  const formatFullTime = (timestamp: number): string => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div
      data-testid="history-entry"
      data-entry-id={entry.id}
      className={`
        px-4 py-3 border-b transition-colors
        ${isSelected ? 'bg-blue-50 border-blue-200' : 'bg-white border-gray-100'}
        ${isPreview ? 'ring-2 ring-blue-400' : ''}
        ${onClick ? 'cursor-pointer hover:bg-gray-50' : ''}
      `}
      onClick={() => onClick?.(entry)}
      onDoubleClick={() => onDoubleClick?.(entry)}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onClick) onClick(entry);
        if (e.key === ' ' && onDoubleClick) onDoubleClick(entry);
      }}
    >
      <div className="flex items-center gap-3">
        {/* Operation Icon */}
        <div
          data-testid="operation-icon"
          className={`w-8 h-8 rounded-full flex items-center justify-center ${getOperationColor(
            entry.operationType,
          )}`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={operationIcons[entry.operationType] || 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'} />
          </svg>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Operation Label */}
          <div data-testid="operation-label" className="text-sm font-medium text-gray-900 truncate">
            {getOperationLabel(entry.operationType)}
          </div>

          {/* User and Time */}
          <div className="flex items-center gap-2 text-xs text-gray-500">
            {/* User Avatar */}
            {entry.userAvatar ? (
              <img
                data-testid="user-avatar"
                src={entry.userAvatar}
                alt={entry.userName}
                className="w-4 h-4 rounded-full"
              />
            ) : (
              <div
                data-testid="user-initial"
                className="w-4 h-4 rounded-full bg-gray-300 flex items-center justify-center text-[10px] font-medium"
              >
                {entry.userName.charAt(0).toUpperCase()}
              </div>
            )}
            <span data-testid="user-name">{entry.userName}</span>
            <span className="text-gray-300">|</span>
            <span data-testid="time-ago" title={formatFullTime(entry.timestamp)}>
              {formatTime(entry.timestamp)}
            </span>
          </div>

          {/* Details (if expanded) */}
          {showDetails && entry.operationData && (
            <div
              data-testid="operation-details"
              className="mt-2 p-2 bg-gray-50 rounded text-xs text-gray-600 font-mono"
            >
              <pre className="overflow-x-auto">
                {JSON.stringify(entry.operationData, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Version Badge */}
        <div
          data-testid="version-badge"
          className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded"
        >
          v{entry.version}
        </div>

        {/* Restore Button */}
        {onRestore && (
          <button
            data-testid="restore-button"
            onClick={(e) => {
              e.stopPropagation();
              onRestore(entry);
            }}
            className="text-sm text-blue-600 hover:text-blue-800 font-medium px-2 py-1 hover:bg-blue-50 rounded"
            title={`Restore to version ${entry.version}`}
          >
            Restore
          </button>
        )}
      </div>
    </div>
  );
};

describe('HistoryEntry', () => {
  afterEach(() => {
    cleanup();
  });

  // Helper to create mock entry
  const createMockEntry = (overrides: Partial<HistoryEntryData> = {}): HistoryEntryData => ({
    id: 'entry-1',
    operationType: 'node:create',
    operationData: { nodeId: 'node-1', x: 100, y: 100 },
    timestamp: Date.now() - 5 * 60 * 1000, // 5 minutes ago
    userId: 'user-1',
    userName: 'John Doe',
    version: 1,
    ...overrides,
  });

  describe('Rendering', () => {
    it('should render entry data', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByTestId('history-entry')).toBeInTheDocument();
      expect(screen.getByTestId('operation-label')).toBeInTheDocument();
      expect(screen.getByTestId('user-name')).toBeInTheDocument();
      expect(screen.getByTestId('time-ago')).toBeInTheDocument();
      expect(screen.getByTestId('version-badge')).toBeInTheDocument();
    });

    it('should display correct operation label', () => {
      const entry = createMockEntry({ operationType: 'node:create' });
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('Created node')).toBeInTheDocument();
    });

    it('should display user name', () => {
      const entry = createMockEntry({ userName: 'Alice Smith' });
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    });

    it('should display version number', () => {
      const entry = createMockEntry({ version: 42 });
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('v42')).toBeInTheDocument();
    });
  });

  describe('User Information', () => {
    it('should display user avatar when provided', () => {
      const entry = createMockEntry({ userAvatar: 'https://example.com/avatar.jpg' });
      render(<HistoryEntry entry={entry} />);

      const avatar = screen.getByTestId('user-avatar');
      expect(avatar).toHaveAttribute('src', 'https://example.com/avatar.jpg');
    });

    it('should display user initial when no avatar', () => {
      const entry = createMockEntry({ userName: 'Jane Doe' });
      render(<HistoryEntry entry={entry} />);

      const initial = screen.getByTestId('user-initial');
      expect(initial).toHaveTextContent('J');
    });
  });

  describe('Operation Type Icons', () => {
    it('should display operation icon', () => {
      const entry = createMockEntry({ operationType: 'node:create' });
      render(<HistoryEntry entry={entry} />);

      const icon = screen.getByTestId('operation-icon');
      expect(icon).toBeInTheDocument();
      expect(icon.querySelector('svg')).toBeInTheDocument();
    });

    it('should have correct color for create operation', () => {
      const entry = createMockEntry({ operationType: 'node:create' });
      render(<HistoryEntry entry={entry} />);

      const icon = screen.getByTestId('operation-icon');
      expect(icon).toHaveClass('text-green-600');
    });

    it('should have correct color for delete operation', () => {
      const entry = createMockEntry({ operationType: 'node:delete' });
      render(<HistoryEntry entry={entry} />);

      const icon = screen.getByTestId('operation-icon');
      expect(icon).toHaveClass('text-red-600');
    });

    it('should have correct color for update operation', () => {
      const entry = createMockEntry({ operationType: 'node:update' });
      render(<HistoryEntry entry={entry} />);

      const icon = screen.getByTestId('operation-icon');
      expect(icon).toHaveClass('text-blue-600');
    });
  });

  describe('Time Formatting', () => {
    it('should display "Just now" for recent entries', () => {
      const entry = createMockEntry({ timestamp: Date.now() - 30 * 1000 }); // 30 seconds ago
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('Just now')).toBeInTheDocument();
    });

    it('should display minutes ago', () => {
      const entry = createMockEntry({ timestamp: Date.now() - 15 * 60 * 1000 }); // 15 minutes ago
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('15m ago')).toBeInTheDocument();
    });

    it('should display hours ago', () => {
      const entry = createMockEntry({ timestamp: Date.now() - 3 * 60 * 60 * 1000 }); // 3 hours ago
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('3h ago')).toBeInTheDocument();
    });

    it('should display days ago', () => {
      const entry = createMockEntry({ timestamp: Date.now() - 2 * 24 * 60 * 60 * 1000 }); // 2 days ago
      render(<HistoryEntry entry={entry} />);

      expect(screen.getByText('2d ago')).toBeInTheDocument();
    });

    it('should have full timestamp in title', () => {
      const timestamp = Date.now() - 60 * 1000;
      const entry = createMockEntry({ timestamp });
      render(<HistoryEntry entry={entry} />);

      const timeElement = screen.getByTestId('time-ago');
      expect(timeElement).toHaveAttribute('title');
    });
  });

  describe('Interaction Handling', () => {
    it('should call onClick when clicked', () => {
      const onClick = vi.fn();
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onClick={onClick} />);

      fireEvent.click(screen.getByTestId('history-entry'));

      expect(onClick).toHaveBeenCalledWith(entry);
    });

    it('should call onDoubleClick when double-clicked', () => {
      const onDoubleClick = vi.fn();
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onDoubleClick={onDoubleClick} />);

      fireEvent.doubleClick(screen.getByTestId('history-entry'));

      expect(onDoubleClick).toHaveBeenCalledWith(entry);
    });

    it('should call onRestore when restore button clicked', () => {
      const onRestore = vi.fn();
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onRestore={onRestore} />);

      fireEvent.click(screen.getByTestId('restore-button'));

      expect(onRestore).toHaveBeenCalledWith(entry);
    });

    it('should not trigger onClick when restore button clicked', () => {
      const onClick = vi.fn();
      const onRestore = vi.fn();
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onClick={onClick} onRestore={onRestore} />);

      fireEvent.click(screen.getByTestId('restore-button'));

      expect(onRestore).toHaveBeenCalled();
      expect(onClick).not.toHaveBeenCalled();
    });

    it('should be keyboard accessible', () => {
      const onClick = vi.fn();
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onClick={onClick} />);

      const historyEntry = screen.getByTestId('history-entry');
      fireEvent.keyDown(historyEntry, { key: 'Enter' });

      expect(onClick).toHaveBeenCalled();
    });
  });

  describe('Selection State', () => {
    it('should have selected styling when selected', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} isSelected={true} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).toHaveClass('bg-blue-50');
    });

    it('should not have selected styling when not selected', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} isSelected={false} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).toHaveClass('bg-white');
    });

    it('should have preview styling when in preview mode', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} isPreview={true} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).toHaveClass('ring-2');
    });
  });

  describe('Details Display', () => {
    it('should show operation details when showDetails is true', () => {
      const entry = createMockEntry({
        operationData: { nodeId: 'node-1', x: 100, y: 200 },
      });
      render(<HistoryEntry entry={entry} showDetails={true} />);

      const details = screen.getByTestId('operation-details');
      expect(details).toBeInTheDocument();
      expect(details).toHaveTextContent('node-1');
    });

    it('should not show details when showDetails is false', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} showDetails={false} />);

      expect(screen.queryByTestId('operation-details')).not.toBeInTheDocument();
    });
  });

  describe('Restore Button', () => {
    it('should show restore button when onRestore provided', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onRestore={vi.fn()} />);

      expect(screen.getByTestId('restore-button')).toBeInTheDocument();
    });

    it('should not show restore button when onRestore not provided', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} />);

      expect(screen.queryByTestId('restore-button')).not.toBeInTheDocument();
    });

    it('should have correct title on restore button', () => {
      const entry = createMockEntry({ version: 5 });
      render(<HistoryEntry entry={entry} onRestore={vi.fn()} />);

      const button = screen.getByTestId('restore-button');
      expect(button).toHaveAttribute('title', 'Restore to version 5');
    });
  });

  describe('Operation Types', () => {
    const operationTypes = [
      { type: 'node:create', label: 'Created node' },
      { type: 'node:update', label: 'Updated node' },
      { type: 'node:delete', label: 'Deleted node' },
      { type: 'node:move', label: 'Moved node' },
      { type: 'edge:create', label: 'Created connection' },
      { type: 'edge:delete', label: 'Deleted connection' },
      { type: 'canvas:update', label: 'Updated canvas settings' },
      { type: 'restore', label: 'Restored to version' },
    ];

    operationTypes.forEach(({ type, label }) => {
      it(`should display correct label for ${type}`, () => {
        const entry = createMockEntry({ operationType: type });
        render(<HistoryEntry entry={entry} />);

        expect(screen.getByText(label)).toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('should have role button when clickable', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onClick={vi.fn()} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).toHaveAttribute('role', 'button');
    });

    it('should be focusable when clickable', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} onClick={vi.fn()} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).toHaveAttribute('tabIndex', '0');
    });

    it('should not have role when not clickable', () => {
      const entry = createMockEntry();
      render(<HistoryEntry entry={entry} />);

      const historyEntry = screen.getByTestId('history-entry');
      expect(historyEntry).not.toHaveAttribute('role');
    });
  });
});
