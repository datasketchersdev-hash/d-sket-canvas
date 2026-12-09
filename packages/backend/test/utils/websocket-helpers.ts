import { io, Socket } from 'socket.io-client';

/**
 * WebSocket Test Helpers
 *
 * Utility functions for testing WebSocket/Socket.io functionality
 * in end-to-end and integration tests.
 */

export interface TestSocketOptions {
  token?: string;
  namespace?: string;
  transports?: string[];
  autoConnect?: boolean;
  reconnection?: boolean;
}

/**
 * Create a test socket connection with authentication
 */
export async function createTestSocket(
  token: string,
  namespace = '/canvas',
  options: Partial<TestSocketOptions> = {},
): Promise<Socket> {
  const url = process.env.WS_URL || 'http://localhost:3000';

  return new Promise((resolve, reject) => {
    const socket = io(`${url}${namespace}`, {
      auth: { token },
      transports: options.transports || ['websocket'],
      autoConnect: options.autoConnect !== false,
      reconnection: options.reconnection || false,
      timeout: 5000,
    });

    const connectHandler = () => {
      socket.off('connect_error', errorHandler);
      resolve(socket);
    };

    const errorHandler = (error: Error) => {
      socket.off('connect', connectHandler);
      reject(error);
    };

    socket.once('connect', connectHandler);
    socket.once('connect_error', errorHandler);

    // Timeout fallback
    setTimeout(() => {
      socket.off('connect', connectHandler);
      socket.off('connect_error', errorHandler);
      reject(new Error('Connection timeout'));
    }, 10000);
  });
}

/**
 * Join a canvas room and wait for acknowledgment
 */
export async function joinCanvas(
  socket: Socket,
  canvasId: string,
  userId?: string,
): Promise<{
  success: boolean;
  message: string;
  participants?: any[];
  canvasState?: any;
}> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Join canvas timeout'));
    }, 5000);

    socket.emit('canvas:join', { canvasId, userId: userId || socket.id }, (response: any) => {
      clearTimeout(timeoutId);
      resolve(response);
    });
  });
}

/**
 * Leave a canvas room
 */
export async function leaveCanvas(socket: Socket): Promise<{
  success: boolean;
  message: string;
}> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Leave canvas timeout'));
    }, 5000);

    socket.emit('canvas:leave', {}, (response: any) => {
      clearTimeout(timeoutId);
      resolve(response);
    });
  });
}

/**
 * Wait for a specific event from the socket
 */
export function waitForEvent<T = any>(socket: Socket, event: string, timeout = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for event: ${event}`));
    }, timeout);

    const handler = (data: T) => {
      clearTimeout(timeoutId);
      socket.off(event, handler);
      resolve(data);
    };

    socket.on(event, handler);
  });
}

/**
 * Wait for multiple events
 */
export function waitForEvents<T = any>(
  socket: Socket,
  event: string,
  count: number,
  timeout = 5000,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const events: T[] = [];

    const timeoutId = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for ${count} events: ${event}, received ${events.length}`));
    }, timeout);

    const handler = (data: T) => {
      events.push(data);
      if (events.length === count) {
        clearTimeout(timeoutId);
        socket.off(event, handler);
        resolve(events);
      }
    };

    socket.on(event, handler);
  });
}

/**
 * Emit an event and wait for acknowledgment
 */
export function emitAndWait<T = any>(
  socket: Socket,
  event: string,
  data: any,
  timeout = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`Timeout waiting for ack: ${event}`));
    }, timeout);

    socket.emit(event, data, (response: T) => {
      clearTimeout(timeoutId);
      resolve(response);
    });
  });
}

/**
 * Create a node via WebSocket
 */
export async function createNode(
  socket: Socket,
  nodeData: {
    id?: string;
    type?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    text?: string;
  },
): Promise<void> {
  socket.emit('element:create', {
    elementId: nodeData.id || `node-${Date.now()}`,
    type: nodeData.type || 'text',
    data: {
      x: nodeData.x || 100,
      y: nodeData.y || 100,
      width: nodeData.width || 250,
      height: nodeData.height || 120,
      text: nodeData.text || '',
    },
  });
}

/**
 * Update a node via WebSocket
 */
export async function updateNode(
  socket: Socket,
  nodeId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  socket.emit('element:update', {
    elementId: nodeId,
    changes,
  });
}

/**
 * Delete a node via WebSocket
 */
export async function deleteNode(socket: Socket, nodeId: string): Promise<void> {
  socket.emit('element:delete', {
    elementId: nodeId,
  });
}

/**
 * Move cursor via WebSocket
 */
export async function moveCursor(socket: Socket, x: number, y: number): Promise<void> {
  socket.emit('cursor:move', { x, y });
}

/**
 * Update selection via WebSocket
 */
export async function updateSelection(socket: Socket, nodeIds: string[]): Promise<void> {
  socket.emit('selection:change', { nodeIds });
}

/**
 * Disconnect socket and wait for cleanup
 */
export async function disconnectSocket(socket: Socket): Promise<void> {
  return new Promise(resolve => {
    if (!socket.connected) {
      resolve();
      return;
    }

    socket.once('disconnect', () => {
      resolve();
    });

    socket.disconnect();

    // Fallback timeout
    setTimeout(resolve, 1000);
  });
}

/**
 * Create multiple test sockets
 */
export async function createMultipleSockets(
  tokens: string[],
  namespace = '/canvas',
): Promise<Socket[]> {
  return Promise.all(tokens.map(token => createTestSocket(token, namespace)));
}

/**
 * Disconnect multiple sockets
 */
export async function disconnectMultipleSockets(sockets: Socket[]): Promise<void> {
  await Promise.all(sockets.map(socket => disconnectSocket(socket)));
}

/**
 * Helper to simulate realistic delays
 */
export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Generate a mock JWT token for testing
 */
export function generateMockToken(userId: string): string {
  // In real tests, you'd use a proper JWT library
  // This is just a placeholder structure
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email: `${userId}@test.com`,
      name: `User ${userId}`,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64');
  const signature = 'mock-signature';

  return `${header}.${payload}.${signature}`;
}

/**
 * Test fixture for canvas data
 */
export const testCanvasFixture = {
  id: 'test-canvas-123',
  name: 'Test Canvas',
  nodes: [
    {
      id: 'node-1',
      type: 'text',
      x: 100,
      y: 100,
      width: 250,
      height: 120,
      text: 'Node 1',
    },
    {
      id: 'node-2',
      type: 'text',
      x: 400,
      y: 100,
      width: 250,
      height: 120,
      text: 'Node 2',
    },
  ],
  edges: [
    {
      id: 'edge-1',
      fromNode: 'node-1',
      toNode: 'node-2',
    },
  ],
};

/**
 * Test fixture for users
 */
export const testUsersFixture = {
  user1: {
    id: 'user-1',
    email: 'user1@test.com',
    name: 'User One',
    token: 'token-user-1',
  },
  user2: {
    id: 'user-2',
    email: 'user2@test.com',
    name: 'User Two',
    token: 'token-user-2',
  },
  user3: {
    id: 'user-3',
    email: 'user3@test.com',
    name: 'User Three',
    token: 'token-user-3',
  },
};
