import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import type React from 'react';

/**
 * Connection Status Types
 */
type ConnectionState = 'connected' | 'connecting' | 'disconnected' | 'reconnecting' | 'error';

/**
 * ConnectionStatus Component
 *
 * Displays the current WebSocket connection status with appropriate
 * visual indicators and optional reconnect button.
 */
interface ConnectionStatusProps {
  state: ConnectionState;
  error?: string | null;
  reconnectAttempts?: number;
  maxReconnectAttempts?: number;
  onReconnect?: () => void;
  showDetails?: boolean;
}

const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  state,
  error,
  reconnectAttempts = 0,
  maxReconnectAttempts = 5,
  onReconnect,
  showDetails = false,
}) => {
  const getStatusConfig = () => {
    switch (state) {
      case 'connected':
        return {
          color: 'bg-green-500',
          text: 'Connected',
          icon: 'CheckCircle',
          pulse: false,
        };
      case 'connecting':
        return {
          color: 'bg-yellow-500',
          text: 'Connecting...',
          icon: 'Loader',
          pulse: true,
        };
      case 'disconnected':
        return {
          color: 'bg-gray-500',
          text: 'Disconnected',
          icon: 'XCircle',
          pulse: false,
        };
      case 'reconnecting':
        return {
          color: 'bg-orange-500',
          text: `Reconnecting (${reconnectAttempts}/${maxReconnectAttempts})...`,
          icon: 'RefreshCw',
          pulse: true,
        };
      case 'error':
        return {
          color: 'bg-red-500',
          text: 'Connection Error',
          icon: 'AlertCircle',
          pulse: false,
        };
      default:
        return {
          color: 'bg-gray-500',
          text: 'Unknown',
          icon: 'HelpCircle',
          pulse: false,
        };
    }
  };

  const config = getStatusConfig();

  return (
    <div
      data-testid="connection-status"
      className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm ${
        state === 'error' ? 'bg-red-100' : 'bg-gray-100'
      }`}
    >
      {/* Status indicator dot */}
      <div
        data-testid="status-indicator"
        className={`w-2 h-2 rounded-full ${config.color} ${
          config.pulse ? 'animate-pulse' : ''
        }`}
      />

      {/* Status text */}
      <span data-testid="status-text" className="text-gray-700">
        {config.text}
      </span>

      {/* Error message */}
      {showDetails && error && state === 'error' && (
        <span data-testid="error-message" className="text-red-600 text-xs ml-2">
          {error}
        </span>
      )}

      {/* Reconnect button */}
      {(state === 'disconnected' || state === 'error') && onReconnect && (
        <button
          data-testid="reconnect-button"
          onClick={onReconnect}
          className="ml-2 text-blue-600 hover:text-blue-800 text-sm font-medium"
        >
          Reconnect
        </button>
      )}
    </div>
  );
};

/**
 * ConnectionStatusBadge Component
 *
 * A minimal badge version for toolbar display.
 */
interface ConnectionStatusBadgeProps {
  isConnected: boolean;
  isReconnecting?: boolean;
  className?: string;
}

const ConnectionStatusBadge: React.FC<ConnectionStatusBadgeProps> = ({
  isConnected,
  isReconnecting = false,
  className = '',
}) => {
  const getState = (): ConnectionState => {
    if (isReconnecting) return 'reconnecting';
    return isConnected ? 'connected' : 'disconnected';
  };

  const state = getState();

  const colorMap: Record<ConnectionState, string> = {
    connected: 'bg-green-500',
    connecting: 'bg-yellow-500',
    disconnected: 'bg-gray-400',
    reconnecting: 'bg-orange-500',
    error: 'bg-red-500',
  };

  const titleMap: Record<ConnectionState, string> = {
    connected: 'Connected to collaboration server',
    connecting: 'Connecting...',
    disconnected: 'Disconnected from collaboration server',
    reconnecting: 'Reconnecting to collaboration server',
    error: 'Connection error',
  };

  return (
    <div
      data-testid="connection-badge"
      title={titleMap[state]}
      className={`w-3 h-3 rounded-full ${colorMap[state]} ${
        state === 'reconnecting' || state === 'connecting' ? 'animate-pulse' : ''
      } ${className}`}
    />
  );
};

describe('ConnectionStatus', () => {
  afterEach(() => {
    cleanup();
  });

  describe('Connected State', () => {
    it('should show connected status', () => {
      render(<ConnectionStatus state="connected" />);

      const statusText = screen.getByTestId('status-text');
      expect(statusText).toHaveTextContent('Connected');
    });

    it('should show green indicator when connected', () => {
      render(<ConnectionStatus state="connected" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('bg-green-500');
    });

    it('should not pulse when connected', () => {
      render(<ConnectionStatus state="connected" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).not.toHaveClass('animate-pulse');
    });

    it('should not show reconnect button when connected', () => {
      render(<ConnectionStatus state="connected" onReconnect={vi.fn()} />);

      expect(screen.queryByTestId('reconnect-button')).not.toBeInTheDocument();
    });
  });

  describe('Connecting State', () => {
    it('should show connecting status', () => {
      render(<ConnectionStatus state="connecting" />);

      const statusText = screen.getByTestId('status-text');
      expect(statusText).toHaveTextContent('Connecting...');
    });

    it('should show yellow indicator when connecting', () => {
      render(<ConnectionStatus state="connecting" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('bg-yellow-500');
    });

    it('should pulse when connecting', () => {
      render(<ConnectionStatus state="connecting" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('animate-pulse');
    });
  });

  describe('Disconnected State', () => {
    it('should show disconnected status', () => {
      render(<ConnectionStatus state="disconnected" />);

      const statusText = screen.getByTestId('status-text');
      expect(statusText).toHaveTextContent('Disconnected');
    });

    it('should show gray indicator when disconnected', () => {
      render(<ConnectionStatus state="disconnected" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('bg-gray-500');
    });

    it('should show reconnect button when disconnected', () => {
      render(<ConnectionStatus state="disconnected" onReconnect={vi.fn()} />);

      expect(screen.getByTestId('reconnect-button')).toBeInTheDocument();
    });

    it('should call onReconnect when button clicked', () => {
      const onReconnect = vi.fn();
      render(<ConnectionStatus state="disconnected" onReconnect={onReconnect} />);

      fireEvent.click(screen.getByTestId('reconnect-button'));

      expect(onReconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe('Reconnecting State', () => {
    it('should show reconnecting status with attempts', () => {
      render(
        <ConnectionStatus
          state="reconnecting"
          reconnectAttempts={3}
          maxReconnectAttempts={5}
        />,
      );

      const statusText = screen.getByTestId('status-text');
      expect(statusText).toHaveTextContent('Reconnecting (3/5)...');
    });

    it('should show orange indicator when reconnecting', () => {
      render(<ConnectionStatus state="reconnecting" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('bg-orange-500');
    });

    it('should pulse when reconnecting', () => {
      render(<ConnectionStatus state="reconnecting" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('animate-pulse');
    });
  });

  describe('Error State', () => {
    it('should show error status', () => {
      render(<ConnectionStatus state="error" />);

      const statusText = screen.getByTestId('status-text');
      expect(statusText).toHaveTextContent('Connection Error');
    });

    it('should show red indicator when error', () => {
      render(<ConnectionStatus state="error" />);

      const indicator = screen.getByTestId('status-indicator');
      expect(indicator).toHaveClass('bg-red-500');
    });

    it('should show error message when showDetails is true', () => {
      render(
        <ConnectionStatus
          state="error"
          error="Connection refused"
          showDetails={true}
        />,
      );

      const errorMessage = screen.getByTestId('error-message');
      expect(errorMessage).toHaveTextContent('Connection refused');
    });

    it('should not show error message when showDetails is false', () => {
      render(
        <ConnectionStatus state="error" error="Connection refused" showDetails={false} />,
      );

      expect(screen.queryByTestId('error-message')).not.toBeInTheDocument();
    });

    it('should show reconnect button on error', () => {
      render(<ConnectionStatus state="error" onReconnect={vi.fn()} />);

      expect(screen.getByTestId('reconnect-button')).toBeInTheDocument();
    });

    it('should have error background styling', () => {
      render(<ConnectionStatus state="error" />);

      const container = screen.getByTestId('connection-status');
      expect(container).toHaveClass('bg-red-100');
    });
  });

  describe('Accessibility', () => {
    it('should have appropriate text content for screen readers', () => {
      render(<ConnectionStatus state="connected" />);

      const status = screen.getByTestId('connection-status');
      expect(status).toHaveTextContent('Connected');
    });

    it('should have clickable reconnect button', () => {
      const onReconnect = vi.fn();
      render(<ConnectionStatus state="disconnected" onReconnect={onReconnect} />);

      const button = screen.getByTestId('reconnect-button');
      expect(button.tagName).toBe('BUTTON');
    });
  });
});

describe('ConnectionStatusBadge', () => {
  afterEach(() => {
    cleanup();
  });

  it('should show green badge when connected', () => {
    render(<ConnectionStatusBadge isConnected={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('bg-green-500');
  });

  it('should show gray badge when disconnected', () => {
    render(<ConnectionStatusBadge isConnected={false} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('bg-gray-400');
  });

  it('should show orange badge when reconnecting', () => {
    render(<ConnectionStatusBadge isConnected={false} isReconnecting={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('bg-orange-500');
  });

  it('should pulse when reconnecting', () => {
    render(<ConnectionStatusBadge isConnected={false} isReconnecting={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('animate-pulse');
  });

  it('should not pulse when connected', () => {
    render(<ConnectionStatusBadge isConnected={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).not.toHaveClass('animate-pulse');
  });

  it('should have tooltip title for connected state', () => {
    render(<ConnectionStatusBadge isConnected={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveAttribute('title', 'Connected to collaboration server');
  });

  it('should have tooltip title for disconnected state', () => {
    render(<ConnectionStatusBadge isConnected={false} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveAttribute('title', 'Disconnected from collaboration server');
  });

  it('should have tooltip title for reconnecting state', () => {
    render(<ConnectionStatusBadge isConnected={false} isReconnecting={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveAttribute('title', 'Reconnecting to collaboration server');
  });

  it('should apply custom className', () => {
    render(<ConnectionStatusBadge isConnected={true} className="custom-class" />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('custom-class');
  });

  it('should have correct size', () => {
    render(<ConnectionStatusBadge isConnected={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('w-3', 'h-3');
  });

  it('should be rounded', () => {
    render(<ConnectionStatusBadge isConnected={true} />);

    const badge = screen.getByTestId('connection-badge');
    expect(badge).toHaveClass('rounded-full');
  });
});
