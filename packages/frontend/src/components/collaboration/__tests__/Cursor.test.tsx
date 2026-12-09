import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type React from 'react';

/**
 * Cursor Component
 *
 * Displays a remote user's cursor on the canvas with their name and color.
 */
interface CursorProps {
  userId: string;
  userName: string;
  color: string;
  x: number;
  y: number;
  isTyping?: boolean;
  transform?: { x: number; y: number; zoom: number };
}

const Cursor: React.FC<CursorProps> = ({
  userId,
  userName,
  color,
  x,
  y,
  isTyping = false,
  transform = { x: 0, y: 0, zoom: 1 },
}) => {
  // Apply viewport transform
  const transformedX = (x - transform.x) * transform.zoom;
  const transformedY = (y - transform.y) * transform.zoom;

  return (
    <div
      data-testid="remote-cursor"
      data-user-id={userId}
      className="absolute pointer-events-none z-50 transition-all duration-75"
      style={{
        left: `${transformedX}px`,
        top: `${transformedY}px`,
        transform: 'translate(-2px, -2px)',
      }}
    >
      {/* Cursor SVG */}
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ color }}
      >
        <path
          d="M5.5 3.21V20.8a0.91 0.91 0 0 0 1.42 0.75l4.58 -4.58 3.19 6.39a0.91 0.91 0 0 0 1.21 0.41l2.56 -1.28a0.91 0.91 0 0 0 0.41 -1.21l-3.19 -6.39h6.41a0.91 0.91 0 0 0 0.65 -1.55L6.15 2.56A0.91 0.91 0 0 0 5.5 3.21Z"
          fill="currentColor"
        />
      </svg>

      {/* User name label */}
      <div
        data-testid="cursor-label"
        className="absolute left-5 top-5 px-2 py-1 rounded text-xs text-white whitespace-nowrap"
        style={{ backgroundColor: color }}
      >
        {userName}
        {isTyping && (
          <span data-testid="typing-indicator" className="ml-1 animate-pulse">
            ...
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * CursorOverlay Component
 *
 * Renders all remote cursors on the canvas.
 */
interface RemoteCursor {
  userId: string;
  userName: string;
  color: string;
  x: number;
  y: number;
  isTyping?: boolean;
}

interface CursorOverlayProps {
  cursors: RemoteCursor[];
  currentUserId: string;
  transform?: { x: number; y: number; zoom: number };
}

const CursorOverlay: React.FC<CursorOverlayProps> = ({
  cursors,
  currentUserId,
  transform = { x: 0, y: 0, zoom: 1 },
}) => {
  // Filter out current user's cursor
  const remoteCursors = cursors.filter((cursor) => cursor.userId !== currentUserId);

  return (
    <div
      data-testid="cursor-overlay"
      className="absolute inset-0 pointer-events-none overflow-hidden"
    >
      {remoteCursors.map((cursor) => (
        <Cursor
          key={cursor.userId}
          userId={cursor.userId}
          userName={cursor.userName}
          color={cursor.color}
          x={cursor.x}
          y={cursor.y}
          isTyping={cursor.isTyping}
          transform={transform}
        />
      ))}
    </div>
  );
};

describe('Cursor', () => {
  const defaultProps: CursorProps = {
    userId: 'user-123',
    userName: 'Test User',
    color: '#FF6B6B',
    x: 500,
    y: 300,
  };

  afterEach(() => {
    cleanup();
  });

  it('should render cursor with correct color', () => {
    render(<Cursor {...defaultProps} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toBeInTheDocument();

    const svg = cursor.querySelector('svg');
    expect(svg).toHaveStyle({ color: '#FF6B6B' });
  });

  it('should show user name', () => {
    render(<Cursor {...defaultProps} />);

    const label = screen.getByTestId('cursor-label');
    expect(label).toHaveTextContent('Test User');
  });

  it('should animate position changes', () => {
    render(<Cursor {...defaultProps} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveClass('transition-all');
  });

  it('should show typing indicator', () => {
    render(<Cursor {...defaultProps} isTyping={true} />);

    const typingIndicator = screen.getByTestId('typing-indicator');
    expect(typingIndicator).toBeInTheDocument();
    expect(typingIndicator).toHaveClass('animate-pulse');
  });

  it('should not show typing indicator by default', () => {
    render(<Cursor {...defaultProps} />);

    expect(screen.queryByTestId('typing-indicator')).not.toBeInTheDocument();
  });

  it('should position cursor at correct coordinates', () => {
    render(<Cursor {...defaultProps} x={200} y={150} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveStyle({
      left: '200px',
      top: '150px',
    });
  });

  it('should apply viewport transform', () => {
    const transform = { x: 100, y: 50, zoom: 2 };

    render(<Cursor {...defaultProps} x={300} y={200} transform={transform} />);

    const cursor = screen.getByTestId('remote-cursor');
    // transformedX = (300 - 100) * 2 = 400
    // transformedY = (200 - 50) * 2 = 300
    expect(cursor).toHaveStyle({
      left: '400px',
      top: '300px',
    });
  });

  it('should have correct data attributes', () => {
    render(<Cursor {...defaultProps} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveAttribute('data-user-id', 'user-123');
  });

  it('should have correct z-index for layering', () => {
    render(<Cursor {...defaultProps} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveClass('z-50');
  });

  it('should disable pointer events', () => {
    render(<Cursor {...defaultProps} />);

    const cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveClass('pointer-events-none');
  });

  it('should apply label background color', () => {
    render(<Cursor {...defaultProps} color="#4ECDC4" />);

    const label = screen.getByTestId('cursor-label');
    expect(label).toHaveStyle({ backgroundColor: '#4ECDC4' });
  });
});

describe('CursorOverlay', () => {
  const mockCursors: RemoteCursor[] = [
    { userId: 'user-1', userName: 'User 1', color: '#FF6B6B', x: 100, y: 100 },
    { userId: 'user-2', userName: 'User 2', color: '#4ECDC4', x: 200, y: 200 },
    { userId: 'user-3', userName: 'User 3', color: '#45B7D1', x: 300, y: 300 },
  ];

  afterEach(() => {
    cleanup();
  });

  it('should render all remote cursors', () => {
    render(
      <CursorOverlay cursors={mockCursors} currentUserId="current-user" />,
    );

    const cursors = screen.getAllByTestId('remote-cursor');
    expect(cursors).toHaveLength(3);
  });

  it('should transform coordinates correctly', () => {
    const transform = { x: 50, y: 50, zoom: 1.5 };

    render(
      <CursorOverlay
        cursors={[mockCursors[0]]}
        currentUserId="current-user"
        transform={transform}
      />,
    );

    const cursor = screen.getByTestId('remote-cursor');
    // transformedX = (100 - 50) * 1.5 = 75
    // transformedY = (100 - 50) * 1.5 = 75
    expect(cursor).toHaveStyle({
      left: '75px',
      top: '75px',
    });
  });

  it('should not render own cursor', () => {
    render(
      <CursorOverlay cursors={mockCursors} currentUserId="user-1" />,
    );

    const cursors = screen.getAllByTestId('remote-cursor');
    expect(cursors).toHaveLength(2);

    // Check that user-1 cursor is not rendered
    const userIds = cursors.map((c) => c.getAttribute('data-user-id'));
    expect(userIds).not.toContain('user-1');
  });

  it('should render empty when no cursors', () => {
    render(
      <CursorOverlay cursors={[]} currentUserId="current-user" />,
    );

    const overlay = screen.getByTestId('cursor-overlay');
    expect(overlay).toBeEmptyDOMElement();
  });

  it('should render empty when only own cursor', () => {
    render(
      <CursorOverlay
        cursors={[{ userId: 'current-user', userName: 'Me', color: '#FFF', x: 0, y: 0 }]}
        currentUserId="current-user"
      />,
    );

    const overlay = screen.getByTestId('cursor-overlay');
    expect(overlay).toBeEmptyDOMElement();
  });

  it('should cover full container area', () => {
    render(
      <CursorOverlay cursors={mockCursors} currentUserId="current-user" />,
    );

    const overlay = screen.getByTestId('cursor-overlay');
    expect(overlay).toHaveClass('absolute', 'inset-0');
  });

  it('should handle cursor with typing indicator', () => {
    const cursorsWithTyping = [
      { ...mockCursors[0], isTyping: true },
      mockCursors[1],
    ];

    render(
      <CursorOverlay cursors={cursorsWithTyping} currentUserId="current-user" />,
    );

    const typingIndicator = screen.getByTestId('typing-indicator');
    expect(typingIndicator).toBeInTheDocument();
  });

  it('should update when cursors change', () => {
    const { rerender } = render(
      <CursorOverlay cursors={mockCursors} currentUserId="current-user" />,
    );

    expect(screen.getAllByTestId('remote-cursor')).toHaveLength(3);

    // Remove one cursor
    rerender(
      <CursorOverlay
        cursors={mockCursors.slice(0, 2)}
        currentUserId="current-user"
      />,
    );

    expect(screen.getAllByTestId('remote-cursor')).toHaveLength(2);
  });

  it('should handle cursor position updates', () => {
    const initialCursors = [mockCursors[0]];

    const { rerender } = render(
      <CursorOverlay cursors={initialCursors} currentUserId="current-user" />,
    );

    let cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveStyle({ left: '100px', top: '100px' });

    // Update cursor position
    const updatedCursors = [{ ...mockCursors[0], x: 500, y: 400 }];
    rerender(
      <CursorOverlay cursors={updatedCursors} currentUserId="current-user" />,
    );

    cursor = screen.getByTestId('remote-cursor');
    expect(cursor).toHaveStyle({ left: '500px', top: '400px' });
  });
});
