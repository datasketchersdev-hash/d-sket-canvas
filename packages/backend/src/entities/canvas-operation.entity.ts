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
 * Inverse operation data structure for undo operations
 * Contains the data needed to reverse the original operation
 */
export interface InverseOperationData {
  /** The type of operation to perform when undoing */
  type: OperationType;
  /** The target ID for the inverse operation */
  targetId: string;
  /** The data to apply when undoing */
  data: Record<string, unknown>;
}

/**
 * Operation types for canvas modifications
 * Used for operation logging and conflict resolution
 */
export enum OperationType {
  NODE_CREATE = 'node:create',
  NODE_UPDATE = 'node:update',
  NODE_DELETE = 'node:delete',
  NODE_MOVE = 'node:move',
  EDGE_CREATE = 'edge:create',
  EDGE_UPDATE = 'edge:update',
  EDGE_DELETE = 'edge:delete',
  CANVAS_UPDATE = 'canvas:update',
  BATCH = 'batch',
}

/**
 * Status of an operation in the sync pipeline
 */
export enum OperationStatus {
  PENDING = 'pending',
  APPLIED = 'applied',
  CONFLICTED = 'conflicted',
  REJECTED = 'rejected',
}

/**
 * Operation data structure for various operation types
 */
export interface OperationData {
  [key: string]: unknown;
  /** Changes applied by this operation */
  changes?: Record<string, unknown>;
  /** Values before the operation (for undo) */
  previousValues?: Record<string, unknown>;
  /** Full node/edge object for create operations */
  node?: Record<string, unknown>;
  edge?: Record<string, unknown>;
  /** Deleted node/edge for delete operations */
  deletedNode?: Record<string, unknown>;
  deletedEdge?: Record<string, unknown>;
  /** Position data for move operations */
  x?: number;
  y?: number;
  previousX?: number;
  previousY?: number;
  /** Batch operations */
  operations?: Array<{
    type: OperationType;
    targetId: string;
    data: Record<string, unknown>;
  }>;
}

/**
 * Canvas operation entity for real-time synchronization
 *
 * Records all canvas modifications for:
 * - Real-time collaboration sync
 * - Operational Transform (OT) conflict resolution
 * - Offline-first operation queuing
 * - Audit trail and debugging
 *
 * Design principles:
 * - Immutable operation log (operations are never modified)
 * - Version-based ordering for deterministic replay
 * - Client ID for deduplication
 * - Base version tracking for OT transformations
 */
@Entity('canvas_operations')
@Index(['canvasId', 'version'])
@Index(['canvasId', 'createdAt'])
@Index(['canvasId', 'clientId'])
@Index(['userId'])
@Index(['type'])
@Index(['status'])
@Index(['createdAt'])
export class CanvasOperation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Column({
    type: 'enum',
    enum: OperationType,
  })
  type: OperationType;

  @Column({ type: 'varchar', length: 100, nullable: true })
  targetId: string | null;

  @Column({ type: 'jsonb' })
  data: OperationData;

  @Column({ type: 'integer' })
  version: number;

  @Column({ type: 'integer', nullable: true })
  baseVersion: number | null;

  @Column({
    type: 'enum',
    enum: OperationStatus,
    default: OperationStatus.APPLIED,
  })
  status: OperationStatus;

  @Column({ type: 'uuid', nullable: true })
  transformedFrom: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  clientId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  inverseData: InverseOperationData | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'userId' })
  user: User;
}
