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
import { CanvasOperation } from './canvas-operation.entity';

/**
 * Types of conflicts that can occur during collaboration
 */
export enum ConflictType {
  /** Two users editing the same property simultaneously */
  CONCURRENT_EDIT = 'concurrent_edit',
  /** User tries to update a node that was deleted */
  DELETE_UPDATE = 'delete_update',
  /** Parent node/group was deleted while operating on child */
  PARENT_DELETED = 'parent_deleted',
  /** Client's base version doesn't match server version */
  VERSION_MISMATCH = 'version_mismatch',
}

/**
 * Strategies for resolving conflicts
 */
export enum ResolutionStrategy {
  /** Latest timestamp wins (default for most operations) */
  LAST_WRITE_WINS = 'last_write_wins',
  /** First operation preserved (for critical operations) */
  FIRST_WRITE_WINS = 'first_write_wins',
  /** Properties merged from both operations */
  MERGE = 'merge',
  /** User manually resolved the conflict */
  USER_RESOLVED = 'user_resolved',
  /** Automatically transformed via OT */
  AUTO_TRANSFORMED = 'auto_transformed',
}

/**
 * Resolution data structure
 */
export interface ResolutionData {
  /** Merged result if strategy is MERGE */
  mergedResult?: Record<string, unknown>;
  /** Original values from local operation */
  localValues?: Record<string, unknown>;
  /** Original values from remote operation */
  remoteValues?: Record<string, unknown>;
  /** Transformation details if AUTO_TRANSFORMED */
  transformation?: {
    originalOp: Record<string, unknown>;
    transformedOp: Record<string, unknown>;
    appliedAgainst: string[];
  };
  /** User notes if USER_RESOLVED */
  userNotes?: string;
  /** Algorithm version for debugging */
  algorithmVersion?: string;
}

/**
 * Operation conflict entity for tracking and analyzing conflicts
 *
 * Records conflicts for:
 * - Analytics on collaboration patterns
 * - Debugging conflict resolution algorithms
 * - Audit trail for manual resolutions
 * - Improving OT/CRDT algorithms over time
 *
 * Design principles:
 * - All conflicts are recorded (even auto-resolved)
 * - Links to original operations for replay/analysis
 * - Resolution strategy documented for transparency
 * - Timestamps for performance analysis
 */
@Entity('operation_conflicts')
@Index(['canvasId'])
@Index(['conflictType'])
@Index(['resolution'])
@Index(['createdAt'])
@Index(['resolvedAt'])
@Index(['canvasId', 'createdAt'])
@Index('idx_operation_conflicts_local_operation_id', ['localOperationId'])
@Index('idx_operation_conflicts_remote_operation_id', ['remoteOperationId'])
export class OperationConflict {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid', nullable: true })
  localOperationId: string | null;

  @Column({ type: 'uuid', nullable: true })
  remoteOperationId: string | null;

  @Column({
    type: 'enum',
    enum: ConflictType,
  })
  conflictType: ConflictType;

  @Column({
    type: 'enum',
    enum: ResolutionStrategy,
  })
  resolution: ResolutionStrategy;

  @Column({ type: 'jsonb', nullable: true })
  resolutionData: ResolutionData | null;

  @Column({ type: 'uuid', nullable: true })
  resolvedBy: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  resolvedAt: Date | null;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => CanvasOperation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'localOperationId' })
  localOperation: CanvasOperation | null;

  @ManyToOne(() => CanvasOperation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'remoteOperationId' })
  remoteOperation: CanvasOperation | null;
}
