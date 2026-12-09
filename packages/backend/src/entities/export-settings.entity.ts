import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';

/**
 * Export format types supported by the application
 */
export enum ExportFormat {
  JSON = 'json',
  PNG = 'png',
  SVG = 'svg',
  PDF = 'pdf',
}

/**
 * PNG export settings
 */
export interface PngExportSettings {
  /** Width of the exported image in pixels */
  width?: number;
  /** Height of the exported image in pixels */
  height?: number;
  /** Scale factor (1 = 100%, 2 = 200%, etc.) */
  scale?: number;
  /** Background color (hex or 'transparent') */
  background?: string;
  /** Whether to use transparent background */
  transparent?: boolean;
  /** Pixel density for high-DPI displays */
  pixelRatio?: number;
}

/**
 * PDF export settings
 */
export interface PdfExportSettings {
  /** Page size (A4, Letter, etc.) */
  pageSize?: 'A4' | 'A3' | 'Letter' | 'Legal' | 'Tabloid';
  /** Page orientation */
  orientation?: 'portrait' | 'landscape';
  /** Margins in millimeters */
  margins?: {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
  };
  /** Include canvas title as header */
  includeTitle?: boolean;
  /** Include metadata footer */
  includeMetadata?: boolean;
  /** Compression quality (0-100) */
  quality?: number;
}

/**
 * SVG export settings
 */
export interface SvgExportSettings {
  /** Include inline CSS styles */
  includeStyles?: boolean;
  /** Minify SVG output */
  minify?: boolean;
  /** Embed fonts */
  embedFonts?: boolean;
  /** Include background */
  includeBackground?: boolean;
  /** Add viewBox attribute */
  addViewBox?: boolean;
}

/**
 * JSON export settings
 */
export interface JsonExportSettings {
  /** Include metadata (createdAt, updatedAt, etc.) */
  includeMetadata?: boolean;
  /** Pretty print JSON output */
  prettyPrint?: boolean;
  /** Include viewport and settings */
  includeViewport?: boolean;
  /** Include version history */
  includeHistory?: boolean;
  /** Export format version */
  formatVersion?: string;
}

/**
 * Union type for all export settings
 */
export type ExportSettingsData =
  | PngExportSettings
  | PdfExportSettings
  | SvgExportSettings
  | JsonExportSettings;

/**
 * Export settings entity for storing user-specific export preferences
 *
 * Allows users to save and reuse export configurations for different formats.
 * Supports format-specific settings stored as JSONB for flexibility.
 *
 * Features:
 * - Per-canvas and per-user export preferences
 * - Default settings per format
 * - Format-specific configuration options
 *
 * @example
 * ```typescript
 * const exportSetting = new ExportSettings();
 * exportSetting.format = ExportFormat.PNG;
 * exportSetting.settings = {
 *   width: 1920,
 *   height: 1080,
 *   scale: 2,
 *   transparent: true,
 * };
 * exportSetting.isDefault = true;
 * ```
 */
@Entity('export_settings')
@Index(['canvasId', 'userId'])
@Index(['userId', 'format'])
@Index(['canvasId', 'format', 'isDefault'])
export class ExportSettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: ExportFormat,
  })
  format: ExportFormat;

  @Column({
    type: 'jsonb',
    default: {},
    comment: 'Format-specific export settings',
  })
  settings: ExportSettingsData;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => Canvas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
