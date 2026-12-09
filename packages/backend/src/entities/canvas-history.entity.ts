import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Canvas, CanvasNode, CanvasEdge, CanvasViewport, CanvasSettings } from './canvas.entity';
import { User } from './user.entity';

/**
 * Type of change that triggered the history entry
 */
export enum CanvasChangeType {
  CREATE = 'create',
  UPDATE = 'update',
  RESTORE = 'restore',
  AUTO_SAVE = 'auto_save',
}

/**
 * Snapshot of canvas state at a specific version
 * Contains all data needed to fully restore a canvas
 */
export interface CanvasSnapshot {
  name: string;
  description: string | null;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: CanvasViewport;
  settings: CanvasSettings;
}

/**
 * Change metadata for tracking what was modified
 */
export interface ChangeMetadata {
  /** Brief description of the change */
  summary?: string;
  /** Number of nodes affected */
  nodesAffected?: number;
  /** Number of edges affected */
  edgesAffected?: number;
  /** IDs of nodes that were added */
  addedNodeIds?: string[];
  /** IDs of nodes that were removed */
  removedNodeIds?: string[];
  /** IDs of nodes that were modified */
  modifiedNodeIds?: string[];
  /** Source of the change (ui, api, collaboration, ai) */
  source?: 'ui' | 'api' | 'collaboration' | 'ai';
  /** Client information for debugging */
  clientInfo?: {
    userAgent?: string;
    ipAddress?: string;
  };
}

/**
 * Canvas history entity for version tracking and restore functionality
 *
 * Stores complete snapshots of canvas state at each version.
 * Enables:
 * - Version history browsing
 * - Point-in-time restore
 * - Audit trail of changes
 * - Collaboration conflict resolution
 *
 * Storage optimization:
 * - Uses JSONB with compression for efficient snapshot storage
 * - Indexes optimized for version lookup and time-based queries
 * - Automatic cleanup of old versions (configurable retention)
 */
@Entity('canvas_history')
@Index(['canvasId', 'version'], { unique: true })
@Index(['canvasId', 'createdAt'])
@Index(['changedBy'])
@Index(['changeType'])
// Note: GIN index for snapshot is created in migration file
export class CanvasHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'int' })
  version: number;

  @Column({
    type: 'jsonb',
    comment: 'Complete canvas state snapshot for restoration',
  })
  snapshot: CanvasSnapshot;

  @Column({
    type: 'enum',
    enum: CanvasChangeType,
    default: CanvasChangeType.UPDATE,
  })
  changeType: CanvasChangeType;

  @Column({ type: 'uuid', nullable: true })
  changedBy: string | null;

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: 'Optional metadata about the specific changes made',
  })
  changeMetadata: ChangeMetadata | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'changedBy' })
  changedByUser: User | null;
}
