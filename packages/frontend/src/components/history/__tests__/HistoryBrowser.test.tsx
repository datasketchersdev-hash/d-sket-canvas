import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import React from 'react';

/**
 * HistoryBrowser Component Tests
 *
 * Tests for the history browser component including:
 * - Rendering history entries
 * - Grouping by date
 * - Filtering by user
 * - Entry interactions
 * - Infinite scroll
 * - Loading and empty states
 */

// Types
interface HistoryEntry {
  id: string;
  operationType: string;
  operationData: Record<string, unknown>;
  timestamp: number;
  userId: string;
  userName: string;
  userAvatar?: string;
  version: number;
}

interface HistoryBrowserProps {
  entries: HistoryEntry[];
  isLoading?: boolean;
  hasMore?: boolean;
  selectedEntryId?: string | null;
  filterUserId?: string | null;
  users?: Array<{ id: string; name: string }>;
  onEntryClick?: (entry: HistoryEntry) => void;
  onEntryDoubleClick?: (entry: HistoryEntry) => void;
  onLoadMore?: () => void;
  onFilterChange?: (userId: string | null) => void;
}

// Mock HistoryBrowser component
const HistoryBrowser: React.FC<HistoryBrowserProps> = ({
  entries,
  isLoading = false,
  hasMore = false,
  selectedEntryId = null,
  filterUserId = null,
  users = [],
  onEntryClick,
  onEntryDoubleClick,
  onLoadMore,
  onFilterChange,
}) => {
  // Group entries by date
  const groupedEntries = React.useMemo(() => {
    const groups: Map<string, HistoryEntry[]> = new Map();

    entries.forEach((entry) => {
      const date = new Date(entry.timestamp).toLocaleDateString();
      if (!groups.has(date)) {
        groups.set(date, []);
      }
      groups.get(date)!.push(entry);
    });

    return groups;
  }, [entries]);

  // Handle scroll for infinite loading
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 100 && hasMore && !isLoading && onLoadMore) {
      onLoadMore();
    }
  };

  // Get operation display name
  const getOperationLabel = (type: string): string => {
    const labels: Record<string, string> = {
      'node:create': 'Created node',
      'node:update': 'Updated node',
      'node:delete': 'Deleted node',
      'node:move': 'Moved node',
      'edge:create': 'Created connection',
      'edge:delete': 'Deleted connection',
      'canvas:update': 'Updated canvas',
      restore: 'Restored version',
    };
    return labels[type] || type;
  };

  // Format time
  const formatTime = (timestamp: number): string => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  if (entries.length === 0 && !isLoading) {
    return (
      <div data-testid="history-browser" className="p-4">
        <div data-testid="empty-state" className="text-center text-gray-500">
          No history entries
        </div>
      </div>
    );
  }

  return (
    <div data-testid="history-browser" className="flex flex-col h-full">
      {/* Filter dropdown */}
      {users.length > 0 && (
        <div className="p-2 border-b">
          <select
            data-testid="user-filter"
            value={filterUserId || ''}
            onChange={(e) => onFilterChange?.(e.target.value || null)}
            className="w-full px-3 py-2 border rounded"
          >
            <option value="">All users</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Entries list */}
      <div
        data-testid="history-list"
        className="flex-1 overflow-y-auto"
        onScroll={handleScroll}
      >
        {Array.from(groupedEntries.entries()).map(([date, dateEntries]) => (
          <div key={date} data-testid="history-date-group">
            <div
              data-testid="date-header"
              className="sticky top-0 bg-gray-100 px-4 py-2 text-sm font-medium"
            >
              {date}
            </div>
            {dateEntries.map((entry) => (
              <div
                key={entry.id}
                data-testid="history-entry"
                data-entry-id={entry.id}
                className={`px-4 py-3 border-b cursor-pointer hover:bg-gray-50 ${
                  selectedEntryId === entry.id ? 'bg-blue-50 border-blue-200' : ''
                }`}
                onClick={() => onEntryClick?.(entry)}
                onDoubleClick={() => onEntryDoubleClick?.(entry)}
              >
                <div className="flex items-center gap-3">
                  {entry.userAvatar ? (
                    <img
                      src={entry.userAvatar}
                      alt={entry.userName}
                      className="w-8 h-8 rounded-full"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gray-300 flex items-center justify-center">
                      {entry.userName.charAt(0)}
                    </div>
                  )}
                  <div className="flex-1">
                    <div className="text-sm font-medium">{getOperationLabel(entry.operationType)}</div>
                    <div className="text-xs text-gray-500">
                      {entry.userName} at {formatTime(entry.timestamp)}
                    </div>
                  </div>
                  <div className="text-xs text-gray-400">v{entry.version}</div>
                </div>
              </div>
            ))}
          </div>
        ))}

        {/* Loading indicator */}
        {isLoading && (
          <div data-testid="loading-indicator" className="p-4 text-center">
            <div className="animate-spin w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full mx-auto" />
          </div>
        )}
      </div>
    </div>
  );
};

describe('HistoryBrowser', () => {
  afterEach(() => {
    cleanup();
  });

  // Helper to create mock entries
  const createMockEntry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
    id: `entry-${Date.now()}-${Math.random()}`,
    operationType: 'node:create',
    operationData: {},
    timestamp: Date.now(),
    userId: 'user-1',
    userName: 'Test User',
    version: 1,
    ...overrides,
  });

  const mockEntries: HistoryEntry[] = [
    createMockEntry({ id: 'entry-1', operationType: 'node:create', version: 3 }),
    createMockEntry({ id: 'entry-2', operationType: 'node:update', version: 2 }),
    createMockEntry({ id: 'entry-3', operationType: 'node:delete', version: 1 }),
  ];

  describe('Rendering', () => {
    it('should render history entries', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      const entries = screen.getAllByTestId('history-entry');
      expect(entries).toHaveLength(3);
    });

    it('should display operation labels', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      expect(screen.getByText('Created node')).toBeInTheDocument();
      expect(screen.getByText('Updated node')).toBeInTheDocument();
      expect(screen.getByText('Deleted node')).toBeInTheDocument();
    });

    it('should display user names', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      const userNames = screen.getAllByText(/Test User/);
      expect(userNames.length).toBeGreaterThan(0);
    });

    it('should display version numbers', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      expect(screen.getByText('v3')).toBeInTheDocument();
      expect(screen.getByText('v2')).toBeInTheDocument();
      expect(screen.getByText('v1')).toBeInTheDocument();
    });
  });

  describe('Date Grouping', () => {
    it('should group by date', () => {
      const today = Date.now();
      const yesterday = today - 24 * 60 * 60 * 1000;

      const entriesWithDates = [
        createMockEntry({ id: '1', timestamp: today }),
        createMockEntry({ id: '2', timestamp: today }),
        createMockEntry({ id: '3', timestamp: yesterday }),
      ];

      render(<HistoryBrowser entries={entriesWithDates} />);

      const dateGroups = screen.getAllByTestId('history-date-group');
      expect(dateGroups).toHaveLength(2);
    });

    it('should display date headers', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      const dateHeaders = screen.getAllByTestId('date-header');
      expect(dateHeaders.length).toBeGreaterThan(0);
    });
  });

  describe('User Filtering', () => {
    const users = [
      { id: 'user-1', name: 'User One' },
      { id: 'user-2', name: 'User Two' },
    ];

    it('should show filter dropdown when users provided', () => {
      render(<HistoryBrowser entries={mockEntries} users={users} />);

      expect(screen.getByTestId('user-filter')).toBeInTheDocument();
    });

    it('should not show filter when no users', () => {
      render(<HistoryBrowser entries={mockEntries} />);

      expect(screen.queryByTestId('user-filter')).not.toBeInTheDocument();
    });

    it('should call onFilterChange when filter changes', () => {
      const onFilterChange = vi.fn();
      render(
        <HistoryBrowser entries={mockEntries} users={users} onFilterChange={onFilterChange} />,
      );

      const filter = screen.getByTestId('user-filter');
      fireEvent.change(filter, { target: { value: 'user-1' } });

      expect(onFilterChange).toHaveBeenCalledWith('user-1');
    });

    it('should call onFilterChange with null for "All users"', () => {
      const onFilterChange = vi.fn();
      render(
        <HistoryBrowser
          entries={mockEntries}
          users={users}
          filterUserId="user-1"
          onFilterChange={onFilterChange}
        />,
      );

      const filter = screen.getByTestId('user-filter');
      fireEvent.change(filter, { target: { value: '' } });

      expect(onFilterChange).toHaveBeenCalledWith(null);
    });
  });

  describe('Entry Interactions', () => {
    it('should handle entry click for preview', () => {
      const onEntryClick = vi.fn();
      render(<HistoryBrowser entries={mockEntries} onEntryClick={onEntryClick} />);

      const firstEntry = screen.getAllByTestId('history-entry')[0];
      fireEvent.click(firstEntry);

      expect(onEntryClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'entry-1' }));
    });

    it('should handle double-click for restore', () => {
      const onEntryDoubleClick = vi.fn();
      render(<HistoryBrowser entries={mockEntries} onEntryDoubleClick={onEntryDoubleClick} />);

      const firstEntry = screen.getAllByTestId('history-entry')[0];
      fireEvent.doubleClick(firstEntry);

      expect(onEntryDoubleClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'entry-1' }));
    });

    it('should highlight selected entry', () => {
      render(<HistoryBrowser entries={mockEntries} selectedEntryId="entry-2" />);

      const allEntries = screen.getAllByTestId('history-entry');
      const entry2 = allEntries.find((e) => e.getAttribute('data-entry-id') === 'entry-2');
      expect(entry2).toHaveClass('bg-blue-50');
    });
  });

  describe('Infinite Scroll', () => {
    it('should load more on scroll', async () => {
      const onLoadMore = vi.fn();
      const { container } = render(
        <HistoryBrowser entries={mockEntries} hasMore={true} onLoadMore={onLoadMore} />,
      );

      const list = screen.getByTestId('history-list');

      // Simulate scroll to bottom
      Object.defineProperty(list, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(list, 'scrollTop', { value: 900, configurable: true });
      Object.defineProperty(list, 'clientHeight', { value: 100, configurable: true });

      fireEvent.scroll(list);

      expect(onLoadMore).toHaveBeenCalled();
    });

    it('should not load more when no more entries', () => {
      const onLoadMore = vi.fn();
      render(<HistoryBrowser entries={mockEntries} hasMore={false} onLoadMore={onLoadMore} />);

      const list = screen.getByTestId('history-list');

      Object.defineProperty(list, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(list, 'scrollTop', { value: 900, configurable: true });
      Object.defineProperty(list, 'clientHeight', { value: 100, configurable: true });

      fireEvent.scroll(list);

      expect(onLoadMore).not.toHaveBeenCalled();
    });

    it('should not load more while loading', () => {
      const onLoadMore = vi.fn();
      render(
        <HistoryBrowser entries={mockEntries} hasMore={true} isLoading={true} onLoadMore={onLoadMore} />,
      );

      const list = screen.getByTestId('history-list');

      Object.defineProperty(list, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(list, 'scrollTop', { value: 900, configurable: true });
      Object.defineProperty(list, 'clientHeight', { value: 100, configurable: true });

      fireEvent.scroll(list);

      expect(onLoadMore).not.toHaveBeenCalled();
    });
  });

  describe('Loading State', () => {
    it('should show loading indicator', () => {
      render(<HistoryBrowser entries={mockEntries} isLoading={true} />);

      expect(screen.getByTestId('loading-indicator')).toBeInTheDocument();
    });

    it('should not show loading indicator when not loading', () => {
      render(<HistoryBrowser entries={mockEntries} isLoading={false} />);

      expect(screen.queryByTestId('loading-indicator')).not.toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('should show empty state when no entries', () => {
      render(<HistoryBrowser entries={[]} />);

      expect(screen.getByTestId('empty-state')).toBeInTheDocument();
      expect(screen.getByText('No history entries')).toBeInTheDocument();
    });

    it('should not show empty state when loading', () => {
      render(<HistoryBrowser entries={[]} isLoading={true} />);

      // When loading, should show the browser with loading indicator
      expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument();
    });
  });

  describe('Operation Types', () => {
    it('should display correct labels for all operation types', () => {
      const operationTypes = [
        { type: 'node:create', label: 'Created node' },
        { type: 'node:update', label: 'Updated node' },
        { type: 'node:delete', label: 'Deleted node' },
        { type: 'node:move', label: 'Moved node' },
        { type: 'edge:create', label: 'Created connection' },
        { type: 'edge:delete', label: 'Deleted connection' },
        { type: 'canvas:update', label: 'Updated canvas' },
        { type: 'restore', label: 'Restored version' },
      ];

      const entries = operationTypes.map((op, i) =>
        createMockEntry({ id: `entry-${i}`, operationType: op.type }),
      );

      render(<HistoryBrowser entries={entries} />);

      operationTypes.forEach((op) => {
        expect(screen.getByText(op.label)).toBeInTheDocument();
      });
    });
  });

  describe('User Avatars', () => {
    it('should display user avatar when provided', () => {
      const entriesWithAvatar = [
        createMockEntry({ userAvatar: 'https://example.com/avatar.jpg' }),
      ];

      render(<HistoryBrowser entries={entriesWithAvatar} />);

      const avatar = screen.getByRole('img');
      expect(avatar).toHaveAttribute('src', 'https://example.com/avatar.jpg');
    });

    it('should display initials when no avatar', () => {
      const entriesWithoutAvatar = [createMockEntry({ userName: 'John Doe' })];

      render(<HistoryBrowser entries={entriesWithoutAvatar} />);

      expect(screen.getByText('J')).toBeInTheDocument();
    });
  });
});
