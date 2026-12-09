/**
 * Session Service
 *
 * Manages active WebSocket sessions and presence information.
 * Uses Redis for distributed state management across multiple instances.
 */

import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { RedisConfigService } from '../common/config/redis.config';
import { Participant, CursorUpdate } from '../gateways/dto';

/**
 * Session data stored in Redis
 */
interface SessionData {
  userId: string;
  socketId: string;
  userName: string;
  userAvatar: string | null;
  joinedAt: number;
}

/**
 * Cursor data stored in Redis
 */
interface CursorData {
  x: number;
  y: number;
  timestamp: number;
}

/**
 * Selection data stored in Redis
 */
interface SelectionData {
  nodes: string[];
  edges: string[];
  timestamp: number;
}

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly redis: Redis;

  // Redis key prefixes
  private readonly CANVAS_SESSIONS_PREFIX = 'canvas:sessions:';
  private readonly USER_CANVASES_PREFIX = 'user:canvases:';
  private readonly CURSOR_PREFIX = 'canvas:cursor:';
  private readonly SELECTION_PREFIX = 'canvas:selection:';
  private readonly SOCKET_SESSION_PREFIX = 'socket:session:';

  // TTL values
  private readonly CURSOR_TTL = 5; // 5 seconds
  private readonly SELECTION_TTL = 60; // 60 seconds
  // #337: Reduced from 1 hour to 5 minutes. Sessions are refreshed on every
  // operation via refreshSession(), so active users are not affected.
  // Ghost participants (disconnected without a clean leave) expire within 5 min.
  private readonly SESSION_TTL = 300; // 5 minutes

  constructor(private readonly redisConfigService: RedisConfigService) {
    this.redis = this.redisConfigService.getClient();
  }

  // ============================================================================
  // Session Management
  // ============================================================================

  /**
   * Add a user to a canvas session
   */
  async addUserToCanvas(
    canvasId: string,
    userId: string,
    socketId: string,
    userName: string,
    userAvatar: string | null,
  ): Promise<void> {
    const sessionData: SessionData = {
      userId,
      socketId,
      userName,
      userAvatar,
      joinedAt: Date.now(),
    };

    const pipeline = this.redis.pipeline();

    // Add to canvas sessions (hash)
    pipeline.hset(
      `${this.CANVAS_SESSIONS_PREFIX}${canvasId}`,
      `user:${userId}`,
      JSON.stringify(sessionData),
    );
    pipeline.expire(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`, this.SESSION_TTL);

    // Track user's active canvases (set)
    pipeline.sadd(`${this.USER_CANVASES_PREFIX}${userId}`, canvasId);
    pipeline.expire(`${this.USER_CANVASES_PREFIX}${userId}`, this.SESSION_TTL);

    // Map socket to session for quick lookup on disconnect
    pipeline.set(
      `${this.SOCKET_SESSION_PREFIX}${socketId}`,
      JSON.stringify({ canvasId, userId }),
      'EX',
      this.SESSION_TTL,
    );

    await pipeline.exec();

    this.logger.debug(`User ${userId} added to canvas ${canvasId} (socket: ${socketId})`);
  }

  /**
   * Remove a user from a canvas session
   */
  async removeUserFromCanvas(canvasId: string, userId: string): Promise<void> {
    const pipeline = this.redis.pipeline();

    // Remove from canvas sessions
    pipeline.hdel(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`, `user:${userId}`);

    // Remove from user's active canvases
    pipeline.srem(`${this.USER_CANVASES_PREFIX}${userId}`, canvasId);

    // Remove cursor data
    pipeline.hdel(`${this.CURSOR_PREFIX}${canvasId}`, userId);

    // Remove selection data
    pipeline.hdel(`${this.SELECTION_PREFIX}${canvasId}`, userId);

    await pipeline.exec();

    this.logger.debug(`User ${userId} removed from canvas ${canvasId}`);
  }

  /**
   * Remove a user by socket ID (for disconnect handling).
   *
   * #334: Uses GETDEL (atomic get-and-delete) to prevent the double-removal
   * race condition that can occur when two disconnect events fire concurrently
   * for the same socket ID.  Only the first caller gets the session JSON;
   * subsequent callers receive null and return early without taking any action.
   */
  async removeUserBySocketId(
    socketId: string,
  ): Promise<{ canvasId: string; userId: string } | null> {
    // GETDEL is atomic: returns the value and deletes the key in one operation.
    // If two calls race, only one will receive the non-null JSON.
    const sessionJson = await this.redis.getdel(`${this.SOCKET_SESSION_PREFIX}${socketId}`);

    if (!sessionJson) {
      return null;
    }

    const session = JSON.parse(sessionJson) as { canvasId: string; userId: string };

    await this.removeUserFromCanvas(session.canvasId, session.userId);

    return session;
  }

  /**
   * Get all participants in a canvas
   */
  async getCanvasParticipants(canvasId: string): Promise<Participant[]> {
    const sessionsHash = await this.redis.hgetall(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`);
    const cursorsHash = await this.redis.hgetall(`${this.CURSOR_PREFIX}${canvasId}`);
    const selectionsHash = await this.redis.hgetall(`${this.SELECTION_PREFIX}${canvasId}`);

    const participants: Participant[] = [];

    for (const [key, value] of Object.entries(sessionsHash)) {
      if (!key.startsWith('user:')) continue;

      const session: SessionData = JSON.parse(value);
      // Type assertions are safe here as Redis data was stored with these exact types
      const cursorJson = cursorsHash[session.userId];
      const selectionJson = selectionsHash[session.userId];
      const cursor = cursorJson ? (JSON.parse(cursorJson) as CursorData) : undefined;
      const selection = selectionJson ? (JSON.parse(selectionJson) as SelectionData) : undefined;

      participants.push({
        userId: session.userId,
        socketId: session.socketId,
        userName: session.userName,
        userAvatar: session.userAvatar,
        joinedAt: session.joinedAt,
        cursor: cursor ? { x: cursor.x, y: cursor.y } : undefined,
        selection: selection ? { nodes: selection.nodes, edges: selection.edges } : undefined,
      });
    }

    return participants;
  }

  /**
   * Get all canvases a user is currently in
   */
  async getUserCanvases(userId: string): Promise<string[]> {
    return this.redis.smembers(`${this.USER_CANVASES_PREFIX}${userId}`);
  }

  /**
   * Check if a user is in a specific canvas
   */
  async isUserInCanvas(canvasId: string, userId: string): Promise<boolean> {
    const exists = await this.redis.hexists(
      `${this.CANVAS_SESSIONS_PREFIX}${canvasId}`,
      `user:${userId}`,
    );
    return exists === 1;
  }

  /**
   * Refresh session TTL (call on user activity)
   */
  async refreshSession(canvasId: string, userId: string, socketId: string): Promise<void> {
    const pipeline = this.redis.pipeline();

    pipeline.expire(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`, this.SESSION_TTL);
    pipeline.expire(`${this.USER_CANVASES_PREFIX}${userId}`, this.SESSION_TTL);
    pipeline.expire(`${this.SOCKET_SESSION_PREFIX}${socketId}`, this.SESSION_TTL);

    await pipeline.exec();
  }

  // ============================================================================
  // Cursor Management
  // ============================================================================

  /**
   * Update cursor position for a user in a canvas
   */
  async updateCursor(
    canvasId: string,
    userId: string,
    position: { x: number; y: number },
  ): Promise<void> {
    const cursorData: CursorData = {
      x: position.x,
      y: position.y,
      timestamp: Date.now(),
    };

    await this.redis.hset(`${this.CURSOR_PREFIX}${canvasId}`, userId, JSON.stringify(cursorData));
    await this.redis.expire(`${this.CURSOR_PREFIX}${canvasId}`, this.CURSOR_TTL);
  }

  /**
   * Get all cursors in a canvas
   */
  async getCursors(canvasId: string): Promise<Map<string, CursorUpdate>> {
    const cursorsHash = await this.redis.hgetall(`${this.CURSOR_PREFIX}${canvasId}`);
    const sessionsHash = await this.redis.hgetall(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`);

    const cursors = new Map<string, CursorUpdate>();
    const now = Date.now();

    for (const [userId, cursorJson] of Object.entries(cursorsHash)) {
      const cursor: CursorData = JSON.parse(cursorJson);

      // Skip stale cursors (older than TTL)
      if (now - cursor.timestamp > this.CURSOR_TTL * 1000) {
        continue;
      }

      // Get user info from session
      const sessionJson = sessionsHash[`user:${userId}`];
      if (!sessionJson) continue;

      const session: SessionData = JSON.parse(sessionJson);

      cursors.set(userId, {
        userId,
        userName: session.userName,
        userAvatar: session.userAvatar,
        position: { x: cursor.x, y: cursor.y },
        timestamp: cursor.timestamp,
      });
    }

    return cursors;
  }

  // ============================================================================
  // Selection Management
  // ============================================================================

  /**
   * Update selection for a user in a canvas
   */
  async updateSelection(
    canvasId: string,
    userId: string,
    selectedNodes: string[],
    selectedEdges: string[],
  ): Promise<void> {
    const selectionData: SelectionData = {
      nodes: selectedNodes,
      edges: selectedEdges,
      timestamp: Date.now(),
    };

    await this.redis.hset(
      `${this.SELECTION_PREFIX}${canvasId}`,
      userId,
      JSON.stringify(selectionData),
    );
    await this.redis.expire(`${this.SELECTION_PREFIX}${canvasId}`, this.SELECTION_TTL);
  }

  /**
   * Get all selections in a canvas
   */
  async getSelections(canvasId: string): Promise<Map<string, SelectionData>> {
    const selectionsHash = await this.redis.hgetall(`${this.SELECTION_PREFIX}${canvasId}`);
    const selections = new Map<string, SelectionData>();

    for (const [userId, selectionJson] of Object.entries(selectionsHash)) {
      const selection: SelectionData = JSON.parse(selectionJson);
      selections.set(userId, selection);
    }

    return selections;
  }

  // ============================================================================
  // Cleanup
  // ============================================================================

  /**
   * Clean up all sessions for a canvas (e.g., when canvas is deleted)
   */
  async cleanupCanvas(canvasId: string): Promise<void> {
    const participants = await this.getCanvasParticipants(canvasId);

    const pipeline = this.redis.pipeline();

    // Remove canvas sessions
    pipeline.del(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`);
    pipeline.del(`${this.CURSOR_PREFIX}${canvasId}`);
    pipeline.del(`${this.SELECTION_PREFIX}${canvasId}`);

    // Remove canvas from all participating users
    for (const participant of participants) {
      pipeline.srem(`${this.USER_CANVASES_PREFIX}${participant.userId}`, canvasId);
      pipeline.del(`${this.SOCKET_SESSION_PREFIX}${participant.socketId}`);
    }

    await pipeline.exec();

    this.logger.debug(`Cleaned up all sessions for canvas ${canvasId}`);
  }

  /**
   * Get count of active users in a canvas
   */
  async getCanvasUserCount(canvasId: string): Promise<number> {
    return this.redis.hlen(`${this.CANVAS_SESSIONS_PREFIX}${canvasId}`);
  }
}
