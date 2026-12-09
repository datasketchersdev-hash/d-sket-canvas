import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Canvas } from './canvas.entity';

/**
 * File type enum for categorization
 */
export enum FileType {
  IMAGE = 'image',
  VIDEO = 'video',
  AUDIO = 'audio',
  DOCUMENT = 'document',
  OTHER = 'other',
}

/**
 * File processing status
 */
export enum FileStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

/**
 * File metadata interface for JSONB column
 */
export interface FileMetadata {
  // Image specific
  format?: string | undefined;
  colorSpace?: string | undefined;
  hasAlpha?: boolean | undefined;
  isAnimated?: boolean | undefined;
  // Video specific
  codec?: string | undefined;
  frameRate?: number | undefined;
  bitrate?: number | undefined;
  // Audio specific
  channels?: number | undefined;
  sampleRate?: number | undefined;
  // EXIF data (stripped for privacy, but dimensions preserved)
  orientation?: number | undefined;
  // Additional custom metadata
  [key: string]: unknown;
}

/**
 * File entity for storing uploaded files metadata
 * Supports images, videos, audio, and documents
 */
@Entity('files')
@Index(['userId', 'createdAt'])
@Index(['canvasId'])
@Index(['hash', 'userId'], { unique: true, where: '"deletedAt" IS NULL' })
@Index(['mimeType'])
@Index(['createdAt'])
@Index(['status'])
@Index(['type'])
export class File {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Generated filename for storage (UUID-based)
   */
  @Column({ type: 'varchar', length: 255 })
  filename: string;

  /**
   * Original filename from upload
   */
  @Column({ type: 'varchar', length: 255 })
  originalName: string;

  /**
   * MIME type (e.g., image/jpeg, image/png)
   */
  @Column({ type: 'varchar', length: 100 })
  mimeType: string;

  /**
   * File type category
   */
  @Column({
    type: 'enum',
    enum: FileType,
    default: FileType.OTHER,
  })
  type: FileType;

  /**
   * File size in bytes
   */
  @Column({ type: 'bigint' })
  size: number;

  /**
   * Storage path/key (S3 key or local path)
   */
  @Column({ type: 'varchar', length: 500 })
  path: string;

  /**
   * SHA-256 hash for deduplication
   */
  @Column({ type: 'varchar', length: 64 })
  hash: string;

  /**
   * Uploader user ID
   */
  @Column({ type: 'uuid' })
  userId: string;

  /**
   * Associated canvas ID (optional)
   */
  @Column({ type: 'uuid', nullable: true })
  canvasId: string | null;

  /**
   * Image/video width in pixels
   */
  @Column({ type: 'int', nullable: true })
  width: number | null;

  /**
   * Image/video height in pixels
   */
  @Column({ type: 'int', nullable: true })
  height: number | null;

  /**
   * Video/audio duration in seconds
   */
  @Column({ type: 'int', nullable: true })
  duration: number | null;

  /**
   * Processing status
   */
  @Column({
    type: 'enum',
    enum: FileStatus,
    default: FileStatus.PENDING,
  })
  status: FileStatus;

  /**
   * Additional metadata (JSONB)
   */
  @Column({ type: 'jsonb', default: {} })
  metadata: FileMetadata;

  /**
   * Public URL (if file is public)
   */
  @Column({ type: 'varchar', length: 500, nullable: true })
  publicUrl: string | null;

  /**
   * Expiration time for temporary files
   */
  @Column({ type: 'timestamp with time zone', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deletedAt: Date | null;

  // Relations
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => Canvas, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas | null;

  @OneToMany('Thumbnail', 'file')
  thumbnails: import('./thumbnail.entity').Thumbnail[];
}
