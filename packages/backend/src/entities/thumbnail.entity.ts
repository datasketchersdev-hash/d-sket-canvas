import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { File } from './file.entity';

/**
 * Thumbnail size type enum
 */
export enum ThumbnailSize {
  SMALL = 'small', // 150x150
  MEDIUM = 'medium', // 400x400
  LARGE = 'large', // 800x800
}

/**
 * Thumbnail format enum
 */
export enum ThumbnailFormat {
  JPEG = 'jpeg',
  PNG = 'png',
  WEBP = 'webp',
}

/**
 * Thumbnail entity for storing generated thumbnails
 * Each file can have multiple thumbnails of different sizes
 */
@Entity('thumbnails')
@Index(['fileId', 'size'], { unique: true })
@Index(['fileId'])
@Index(['generatedAt'])
export class Thumbnail {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Reference to the original file
   */
  @Column({ type: 'uuid' })
  fileId: string;

  /**
   * Thumbnail size type
   */
  @Column({
    type: 'enum',
    enum: ThumbnailSize,
  })
  size: ThumbnailSize;

  /**
   * Storage path/key
   */
  @Column({ type: 'varchar', length: 500 })
  path: string;

  /**
   * Thumbnail width in pixels
   */
  @Column({ type: 'int' })
  width: number;

  /**
   * Thumbnail height in pixels
   */
  @Column({ type: 'int' })
  height: number;

  /**
   * Thumbnail format
   */
  @Column({
    type: 'enum',
    enum: ThumbnailFormat,
    default: ThumbnailFormat.WEBP,
  })
  format: ThumbnailFormat;

  /**
   * File size in bytes
   */
  @Column({ type: 'int' })
  fileSize: number;

  /**
   * Public URL for direct access
   */
  @Column({ type: 'varchar', length: 500, nullable: true })
  publicUrl: string | null;

  /**
   * When the thumbnail was generated
   */
  @Column({ type: 'timestamp with time zone' })
  generatedAt: Date;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => File, file => file.thumbnails, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fileId' })
  file: File;
}

/**
 * Thumbnail size dimensions configuration
 */
export const THUMBNAIL_DIMENSIONS: Record<ThumbnailSize, { width: number; height: number }> = {
  [ThumbnailSize.SMALL]: { width: 150, height: 150 },
  [ThumbnailSize.MEDIUM]: { width: 400, height: 400 },
  [ThumbnailSize.LARGE]: { width: 800, height: 800 },
};
