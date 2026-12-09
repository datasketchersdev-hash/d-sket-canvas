import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';

/**
 * Cursor position for real-time collaboration
 */
export interface CursorPosition {
  /** X coordinate on canvas */
  x: number;
  /** Y coordinate on canvas */
  y: number;
  /** Timestamp for staleness detection */
  timestamp: number;
}

/**
 * Viewport state for awareness
 */
export interface Viewport {
  /** X offset of viewport */
  x: number;
  /** Y offset of viewport */
  y: number;
  /** Zoom level (1.0 = 100%) */
  zoom: number;
}

/**
 * Canvas session entity for tracking active editing sessions
 *
 * Tracks real-time collaboration participants:
 * - User presence awareness
 * - Cursor positions and movements
 * - Selection states
 * - Viewport synchronization (optional)
 *
 * Design principles:
 * - Transient by nature (cleaned up on disconnect)
 * - High-frequency cursor updates go to Redis
 * - PostgreSQL stores session metadata and recovery info
 * - Unique cursor colors per user per canvas
 */
@Entity('canvas_sessions')
@Index(['canvasId'])
@Index(['userId'])
@Index(['socketId'])
@Index(['isActive'])
@Index(['canvasId', 'isActive'])
@Index(['userId', 'isActive'])
@Index(['lastActiveAt'])
export class CanvasSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 100 })
  socketId: string;

  @Column({ type: 'varchar', length: 7 })
  cursorColor: string;

  @Column({ type: 'jsonb', nullable: true })
  lastCursorPosition: CursorPosition | null;

  @Column({ type: 'jsonb', nullable: true })
  lastViewport: Viewport | null;

  @Column({ type: 'simple-array', nullable: true })
  selectedNodes: string[] | null;

  @Column({ type: 'simple-array', nullable: true })
  selectedEdges: string[] | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  joinedAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  lastActiveAt: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  leftAt: Date | null;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}

/**
 * Redis key patterns for real-time session data
 *
 * These patterns are documented here for reference but
 * the actual data is stored in Redis, not PostgreSQL.
 *
 * @example
 * ```typescript
 * // Active sessions per canvas (Set)
 * 'canvas:sessions:{canvasId}': Set<string>; // socketIds
 *
 * // Session details (Hash)
 * 'session:{socketId}': {
 *   userId: string;
 *   canvasId: string;
 *   joinedAt: string;
 * };
 *
 * // Cursor positions (Hash with TTL 5s)
 * 'canvas:cursors:{canvasId}': {
 *   [userId: string]: string; // JSON { x, y, timestamp }
 * };
 *
 * // Selections (Hash)
 * 'canvas:selections:{canvasId}': {
 *   [userId: string]: string; // JSON { nodeIds, edgeIds }
 * };
 *
 * // Operation queue for offline sync (List)
 * 'user:pending:{userId}:{canvasId}': Operation[];
 *
 * // Canvas lock for batch operations (String with TTL)
 * 'canvas:lock:{canvasId}': string; // lockerId
 * ```
 */
export interface RedisSessionSchema {
  // Active sessions per canvas (Set)
  'canvas:sessions:{canvasId}': Set<string>;

  // Session details (Hash)
  'session:{socketId}': {
    userId: string;
    canvasId: string;
    joinedAt: string;
  };

  // Cursor positions (Hash with TTL 5s)
  'canvas:cursors:{canvasId}': {
    [userId: string]: string;
  };

  // Selections (Hash)
  'canvas:selections:{canvasId}': {
    [userId: string]: string;
  };

  // Operation queue for offline sync (List)
  'user:pending:{userId}:{canvasId}': Record<string, unknown>[];

  // Canvas lock for batch operations (String with TTL)
  'canvas:lock:{canvasId}': string;
}
