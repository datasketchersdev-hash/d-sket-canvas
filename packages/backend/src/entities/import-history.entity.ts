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
 * Source type for canvas import operations
 */
export enum ImportSourceType {
  /** Import from uploaded file */
  FILE = 'file',
  /** Import from template */
  TEMPLATE = 'template',
  /** Import from URL */
  URL = 'url',
}

/**
 * Source format for canvas import operations
 */
export enum ImportSourceFormat {
  /** D-Sket Canvas native JSON format */
  JSON = 'json',
  /** JSON Canvas 1.0 specification format (Obsidian compatible) */
  JSONCANVAS = 'jsoncanvas',
  /** Excalidraw format */
  EXCALIDRAW = 'excalidraw',
  /** Draw.io (diagrams.net) format */
  DRAWIO = 'drawio',
}

/**
 * Import operation status
 */
export enum ImportStatus {
  /** Import is queued and waiting to be processed */
  PENDING = 'pending',
  /** Import is currently being processed */
  PROCESSING = 'processing',
  /** Import completed successfully */
  COMPLETED = 'completed',
  /** Import failed with errors */
  FAILED = 'failed',
}

/**
 * Import history entity for tracking canvas import operations
 *
 * Records all import operations for audit, debugging, and analytics.
 * Tracks source type, format, status, and statistics for each import.
 *
 * Features:
 * - Complete import audit trail
 * - Error tracking and debugging information
 * - Import statistics (nodes/edges imported)
 * - Support for multiple source formats
 * - Processing status tracking
 *
 * @example
 * ```typescript
 * const importHistory = new ImportHistory();
 * importHistory.sourceType = ImportSourceType.FILE;
 * importHistory.sourceFormat = ImportSourceFormat.JSONCANVAS;
 * importHistory.originalFilename = 'my-diagram.canvas';
 * importHistory.fileSize = 2048;
 * importHistory.status = ImportStatus.PENDING;
 * ```
 */
@Entity('import_history')
@Index(['canvasId'])
@Index(['userId'])
@Index(['status'])
@Index(['sourceType'])
@Index(['sourceFormat'])
@Index(['createdAt'])
@Index(['userId', 'createdAt'])
export class ImportHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: ImportSourceType,
  })
  sourceType: ImportSourceType;

  @Column({
    type: 'enum',
    enum: ImportSourceFormat,
  })
  sourceFormat: ImportSourceFormat;

  @Column({ type: 'varchar', length: 255, nullable: true })
  originalFilename: string | null;

  @Column({ type: 'int', nullable: true })
  fileSize: number | null;

  @Column({
    type: 'enum',
    enum: ImportStatus,
    default: ImportStatus.PENDING,
  })
  status: ImportStatus;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ type: 'int', default: 0 })
  nodesImported: number;

  @Column({ type: 'int', default: 0 })
  edgesImported: number;

  @Column({ type: 'timestamp with time zone', nullable: true })
  importedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
