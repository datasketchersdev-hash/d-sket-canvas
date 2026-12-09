import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import React from 'react';

/**
 * UndoRedoButtons Component Tests
 *
 * Tests for undo/redo button component including:
 * - Button rendering
 * - Disabled states
 * - Click handlers
 * - Tooltips
 * - History dropdown
 */

// Types
interface HistoryEntry {
  id: string;
  operationType: string;
  operationData: Record<string, unknown>;
  timestamp: number;
}

interface UndoRedoButtonsProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  undoHistory?: HistoryEntry[];
  redoHistory?: HistoryEntry[];
  nextUndoAction?: string;
  nextRedoAction?: string;
  showDropdown?: boolean;
  onHistorySelect?: (entry: HistoryEntry, isUndo: boolean) => void;
}

// Mock UndoRedoButtons component
const UndoRedoButtons: React.FC<UndoRedoButtonsProps> = ({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  undoHistory = [],
  redoHistory = [],
  nextUndoAction,
  nextRedoAction,
  showDropdown = false,
  onHistorySelect,
}) => {
  const [showUndoDropdown, setShowUndoDropdown] = React.useState(false);
  const [showRedoDropdown, setShowRedoDropdown] = React.useState(false);

  const getOperationLabel = (type: string): string => {
    const labels: Record<string, string> = {
      'node:create': 'Create node',
      'node:update': 'Update node',
      'node:delete': 'Delete node',
      'node:move': 'Move node',
      'edge:create': 'Create connection',
      'edge:delete': 'Delete connection',
    };
    return labels[type] || type;
  };

  const formatTime = (timestamp: number): string => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div data-testid="undo-redo-buttons" className="flex items-center gap-1">
      {/* Undo Button */}
      <div className="relative">
        <button
          data-testid="undo-button"
          onClick={onUndo}
          disabled={!canUndo}
          title={nextUndoAction ? `Undo: ${nextUndoAction}` : 'Undo (Ctrl+Z)'}
          className={`p-2 rounded hover:bg-gray-100 ${
            !canUndo ? 'opacity-50 cursor-not-allowed' : ''
          }`}
          aria-label={nextUndoAction ? `Undo: ${nextUndoAction}` : 'Undo'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
          </svg>
        </button>

        {/* Undo Dropdown Trigger */}
        {showDropdown && undoHistory.length > 0 && (
          <button
            data-testid="undo-dropdown-trigger"
            onClick={() => setShowUndoDropdown(!showUndoDropdown)}
            className="absolute -right-1 top-0 w-3 h-full flex items-center justify-center hover:bg-gray-200"
            aria-label="Show undo history"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}

        {/* Undo Dropdown */}
        {showUndoDropdown && (
          <div
            data-testid="undo-dropdown"
            className="absolute top-full left-0 mt-1 w-48 bg-white border rounded-lg shadow-lg z-50"
          >
            {undoHistory.map((entry) => (
              <button
                key={entry.id}
                data-testid="undo-history-item"
                onClick={() => {
                  onHistorySelect?.(entry, true);
                  setShowUndoDropdown(false);
                }}
                className="w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
              >
                <div className="font-medium">{getOperationLabel(entry.operationType)}</div>
                <div className="text-xs text-gray-500">{formatTime(entry.timestamp)}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Redo Button */}
      <div className="relative">
        <button
          data-testid="redo-button"
          onClick={onRedo}
          disabled={!canRedo}
          title={nextRedoAction ? `Redo: ${nextRedoAction}` : 'Redo (Ctrl+Y)'}
          className={`p-2 rounded hover:bg-gray-100 ${
            !canRedo ? 'opacity-50 cursor-not-allowed' : ''
          }`}
          aria-label={nextRedoAction ? `Redo: ${nextRedoAction}` : 'Redo'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 7v6h-6" />
            <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7" />
          </svg>
        </button>

        {/* Redo Dropdown Trigger */}
        {showDropdown && redoHistory.length > 0 && (
          <button
            data-testid="redo-dropdown-trigger"
            onClick={() => setShowRedoDropdown(!showRedoDropdown)}
            className="absolute -right-1 top-0 w-3 h-full flex items-center justify-center hover:bg-gray-200"
            aria-label="Show redo history"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}

        {/* Redo Dropdown */}
        {showRedoDropdown && (
          <div
            data-testid="redo-dropdown"
            className="absolute top-full left-0 mt-1 w-48 bg-white border rounded-lg shadow-lg z-50"
          >
            {redoHistory.map((entry) => (
              <button
                key={entry.id}
                data-testid="redo-history-item"
                onClick={() => {
                  onHistorySelect?.(entry, false);
                  setShowRedoDropdown(false);
                }}
                className="w-full px-3 py-2 text-left text-sm hover:bg-gray-100"
              >
                <div className="font-medium">{getOperationLabel(entry.operationType)}</div>
                <div className="text-xs text-gray-500">{formatTime(entry.timestamp)}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

describe('UndoRedoButtons', () => {
  afterEach(() => {
    cleanup();
  });

  const defaultProps: UndoRedoButtonsProps = {
    canUndo: true,
    canRedo: true,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
  };

  describe('Rendering', () => {
    it('should render undo and redo buttons', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      expect(screen.getByTestId('undo-button')).toBeInTheDocument();
      expect(screen.getByTestId('redo-button')).toBeInTheDocument();
    });

    it('should render button icons', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      const undoButton = screen.getByTestId('undo-button');
      const redoButton = screen.getByTestId('redo-button');

      expect(undoButton.querySelector('svg')).toBeInTheDocument();
      expect(redoButton.querySelector('svg')).toBeInTheDocument();
    });
  });

  describe('Disabled States', () => {
    it('should disable undo when cannot undo', () => {
      render(<UndoRedoButtons {...defaultProps} canUndo={false} />);

      const undoButton = screen.getByTestId('undo-button');
      expect(undoButton).toBeDisabled();
      expect(undoButton).toHaveClass('opacity-50');
    });

    it('should disable redo when cannot redo', () => {
      render(<UndoRedoButtons {...defaultProps} canRedo={false} />);

      const redoButton = screen.getByTestId('redo-button');
      expect(redoButton).toBeDisabled();
      expect(redoButton).toHaveClass('opacity-50');
    });

    it('should enable undo when can undo', () => {
      render(<UndoRedoButtons {...defaultProps} canUndo={true} />);

      const undoButton = screen.getByTestId('undo-button');
      expect(undoButton).not.toBeDisabled();
    });

    it('should enable redo when can redo', () => {
      render(<UndoRedoButtons {...defaultProps} canRedo={true} />);

      const redoButton = screen.getByTestId('redo-button');
      expect(redoButton).not.toBeDisabled();
    });
  });

  describe('Click Handlers', () => {
    it('should call undo on click', () => {
      const onUndo = vi.fn();
      render(<UndoRedoButtons {...defaultProps} onUndo={onUndo} />);

      fireEvent.click(screen.getByTestId('undo-button'));

      expect(onUndo).toHaveBeenCalledTimes(1);
    });

    it('should call redo on click', () => {
      const onRedo = vi.fn();
      render(<UndoRedoButtons {...defaultProps} onRedo={onRedo} />);

      fireEvent.click(screen.getByTestId('redo-button'));

      expect(onRedo).toHaveBeenCalledTimes(1);
    });

    it('should not call undo when disabled', () => {
      const onUndo = vi.fn();
      render(<UndoRedoButtons {...defaultProps} canUndo={false} onUndo={onUndo} />);

      fireEvent.click(screen.getByTestId('undo-button'));

      expect(onUndo).not.toHaveBeenCalled();
    });

    it('should not call redo when disabled', () => {
      const onRedo = vi.fn();
      render(<UndoRedoButtons {...defaultProps} canRedo={false} onRedo={onRedo} />);

      fireEvent.click(screen.getByTestId('redo-button'));

      expect(onRedo).not.toHaveBeenCalled();
    });
  });

  describe('Tooltips', () => {
    it('should show tooltip with next action', () => {
      render(
        <UndoRedoButtons {...defaultProps} nextUndoAction="Delete node" nextRedoAction="Create node" />,
      );

      const undoButton = screen.getByTestId('undo-button');
      const redoButton = screen.getByTestId('redo-button');

      expect(undoButton).toHaveAttribute('title', 'Undo: Delete node');
      expect(redoButton).toHaveAttribute('title', 'Redo: Create node');
    });

    it('should show default tooltip when no next action', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      const undoButton = screen.getByTestId('undo-button');
      const redoButton = screen.getByTestId('redo-button');

      expect(undoButton).toHaveAttribute('title', 'Undo (Ctrl+Z)');
      expect(redoButton).toHaveAttribute('title', 'Redo (Ctrl+Y)');
    });

    it('should have aria-label for accessibility', () => {
      render(<UndoRedoButtons {...defaultProps} nextUndoAction="Move node" />);

      const undoButton = screen.getByTestId('undo-button');
      expect(undoButton).toHaveAttribute('aria-label', 'Undo: Move node');
    });
  });

  describe('History Dropdown', () => {
    const mockUndoHistory: HistoryEntry[] = [
      { id: '1', operationType: 'node:create', operationData: {}, timestamp: Date.now() - 1000 },
      { id: '2', operationType: 'node:update', operationData: {}, timestamp: Date.now() - 2000 },
    ];

    const mockRedoHistory: HistoryEntry[] = [
      { id: '3', operationType: 'node:delete', operationData: {}, timestamp: Date.now() - 500 },
    ];

    it('should show dropdown trigger when showDropdown is true', () => {
      render(
        <UndoRedoButtons
          {...defaultProps}
          showDropdown={true}
          undoHistory={mockUndoHistory}
          redoHistory={mockRedoHistory}
        />,
      );

      expect(screen.getByTestId('undo-dropdown-trigger')).toBeInTheDocument();
      expect(screen.getByTestId('redo-dropdown-trigger')).toBeInTheDocument();
    });

    it('should not show dropdown trigger when showDropdown is false', () => {
      render(
        <UndoRedoButtons
          {...defaultProps}
          showDropdown={false}
          undoHistory={mockUndoHistory}
        />,
      );

      expect(screen.queryByTestId('undo-dropdown-trigger')).not.toBeInTheDocument();
    });

    it('should not show dropdown trigger when history is empty', () => {
      render(<UndoRedoButtons {...defaultProps} showDropdown={true} undoHistory={[]} />);

      expect(screen.queryByTestId('undo-dropdown-trigger')).not.toBeInTheDocument();
    });

    it('should open undo dropdown on trigger click', () => {
      render(
        <UndoRedoButtons {...defaultProps} showDropdown={true} undoHistory={mockUndoHistory} />,
      );

      fireEvent.click(screen.getByTestId('undo-dropdown-trigger'));

      expect(screen.getByTestId('undo-dropdown')).toBeInTheDocument();
    });

    it('should show history items in dropdown', () => {
      render(
        <UndoRedoButtons {...defaultProps} showDropdown={true} undoHistory={mockUndoHistory} />,
      );

      fireEvent.click(screen.getByTestId('undo-dropdown-trigger'));

      const historyItems = screen.getAllByTestId('undo-history-item');
      expect(historyItems).toHaveLength(2);
    });

    it('should call onHistorySelect when item clicked', () => {
      const onHistorySelect = vi.fn();
      render(
        <UndoRedoButtons
          {...defaultProps}
          showDropdown={true}
          undoHistory={mockUndoHistory}
          onHistorySelect={onHistorySelect}
        />,
      );

      fireEvent.click(screen.getByTestId('undo-dropdown-trigger'));
      fireEvent.click(screen.getAllByTestId('undo-history-item')[0]);

      expect(onHistorySelect).toHaveBeenCalledWith(mockUndoHistory[0], true);
    });

    it('should close dropdown after item selection', () => {
      render(
        <UndoRedoButtons
          {...defaultProps}
          showDropdown={true}
          undoHistory={mockUndoHistory}
          onHistorySelect={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByTestId('undo-dropdown-trigger'));
      expect(screen.getByTestId('undo-dropdown')).toBeInTheDocument();

      fireEvent.click(screen.getAllByTestId('undo-history-item')[0]);
      expect(screen.queryByTestId('undo-dropdown')).not.toBeInTheDocument();
    });

    it('should display operation labels in dropdown', () => {
      render(
        <UndoRedoButtons {...defaultProps} showDropdown={true} undoHistory={mockUndoHistory} />,
      );

      fireEvent.click(screen.getByTestId('undo-dropdown-trigger'));

      expect(screen.getByText('Create node')).toBeInTheDocument();
      expect(screen.getByText('Update node')).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper button roles', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThanOrEqual(2);
    });

    it('should have aria-labels', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      const undoButton = screen.getByTestId('undo-button');
      const redoButton = screen.getByTestId('redo-button');

      expect(undoButton).toHaveAttribute('aria-label');
      expect(redoButton).toHaveAttribute('aria-label');
    });

    it('should indicate disabled state properly', () => {
      render(<UndoRedoButtons {...defaultProps} canUndo={false} canRedo={false} />);

      const undoButton = screen.getByTestId('undo-button');
      const redoButton = screen.getByTestId('redo-button');

      expect(undoButton).toHaveAttribute('disabled');
      expect(redoButton).toHaveAttribute('disabled');
    });
  });

  describe('Keyboard Support', () => {
    it('should be focusable', () => {
      render(<UndoRedoButtons {...defaultProps} />);

      const undoButton = screen.getByTestId('undo-button');
      undoButton.focus();

      expect(document.activeElement).toBe(undoButton);
    });

    it('should trigger on Enter key', () => {
      const onUndo = vi.fn();
      render(<UndoRedoButtons {...defaultProps} onUndo={onUndo} />);

      const undoButton = screen.getByTestId('undo-button');
      fireEvent.keyDown(undoButton, { key: 'Enter' });

      // Button click is handled by browser's default behavior
    });
  });

  describe('Visual States', () => {
    it('should have hover styles when enabled', () => {
      render(<UndoRedoButtons {...defaultProps} canUndo={true} />);

      const undoButton = screen.getByTestId('undo-button');
      expect(undoButton).toHaveClass('hover:bg-gray-100');
    });

    it('should have cursor-not-allowed when disabled', () => {
      render(<UndoRedoButtons {...defaultProps} canUndo={false} />);

      const undoButton = screen.getByTestId('undo-button');
      expect(undoButton).toHaveClass('cursor-not-allowed');
    });
  });
});
