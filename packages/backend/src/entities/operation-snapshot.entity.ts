import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { Canvas, CanvasNode, CanvasEdge } from './canvas.entity';

/**
 * Canvas snapshot data structure
 * Contains the complete state of a canvas at a specific version
 */
export interface CanvasSnapshotData {
  /** All nodes in the canvas */
  nodes: CanvasNode[];
  /** All edges in the canvas */
  edges: CanvasEdge[];
  /** Viewport state (position and zoom) */
  viewport: { x: number; y: number; zoom: number };
  /** Canvas settings */
  settings: Record<string, unknown>;
}

/**
 * Operation snapshot entity for efficient undo/redo operations
 *
 * Stores periodic full canvas snapshots to enable fast state reconstruction.
 * Instead of replaying all operations from the beginning, the system can:
 * 1. Find the nearest snapshot before the target version
 * 2. Apply only the operations between snapshot and target version
 *
 * Design principles:
 * - Snapshots are created automatically every N operations (configurable)
 * - Older snapshots can be compressed or deleted to save storage
 * - Unique constraint on (canvasId, version) ensures no duplicate snapshots
 * - Indexes optimized for "find nearest snapshot" queries
 */
@Entity('operation_snapshots')
@Unique(['canvasId', 'version'])
@Index(['canvasId', 'version'])
@Index(['createdAt'])
export class OperationSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'integer' })
  version: number;

  @Column({ type: 'jsonb' })
  snapshot: CanvasSnapshotData;

  @Column({ type: 'integer', default: 0 })
  snapshotSize: number;

  @Column({ type: 'boolean', default: false })
  isCompressed: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;
}
