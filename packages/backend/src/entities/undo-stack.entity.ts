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
import { Canvas } from './canvas.entity';
import { User } from './user.entity';
import { CanvasOperation } from './canvas-operation.entity';

/**
 * Stack type enum for undo/redo operations
 */
export enum StackType {
  UNDO = 'undo',
  REDO = 'redo',
}

/**
 * Undo stack entity for per-user undo/redo operations
 *
 * Persists undo and redo stacks to the database for:
 * - Session persistence across page reloads
 * - Multi-device synchronization of undo history
 * - Server-side validation of undo/redo requests
 *
 * Design principles:
 * - Stack position 0 is the top of the stack (most recent operation)
 * - Unique constraint on (canvasId, userId, stackType, position)
 * - Operations expire after 24 hours to prevent unbounded growth
 * - Clearing the redo stack when a new operation is pushed
 * - Maximum stack size enforced by cleanup functions
 *
 * Stack operations:
 * - push_undo_stack: Add new operation to undo stack, clear redo stack
 * - pop_undo_stack: Move top of undo to top of redo, return operation ID
 * - pop_redo_stack: Move top of redo to top of undo, return operation ID
 */
@Entity('undo_stacks')
@Unique(['canvasId', 'userId', 'stackType', 'position'])
@Index(['canvasId', 'userId', 'stackType'])
@Index(['expiresAt'])
@Index('idx_undo_stacks_operation_id', ['operationId'])
@Index('idx_undo_stacks_user_id', ['userId'])
export class UndoStack {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: StackType,
  })
  stackType: StackType;

  @Column({ type: 'integer' })
  position: number;

  @Column({ type: 'uuid' })
  operationId: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  expiresAt: Date | null;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => CanvasOperation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'operationId' })
  operation: CanvasOperation;
}
