import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Workspace } from './workspace.entity';
import { CanvasNode, CanvasEdge, CanvasViewport } from './canvas.entity';

/**
 * Canvas data structure stored in templates
 * Contains the essential canvas elements for template instantiation
 */
export interface TemplateCanvasData {
  /** Array of canvas nodes */
  nodes: CanvasNode[];
  /** Array of canvas edges */
  edges: CanvasEdge[];
  /** Viewport settings (position and zoom) */
  viewport: CanvasViewport;
  /** Optional grid and display settings */
  settings?: {
    gridEnabled?: boolean;
    gridSize?: number;
    snapToGrid?: boolean;
    showMinimap?: boolean;
    theme?: 'light' | 'dark' | 'auto';
  };
}

/**
 * Canvas template entity for reusable canvas structures
 *
 * Templates allow users to create canvases from predefined layouts.
 * Supports both public (community) and workspace-specific templates.
 *
 * Features:
 * - Category-based organization (flowchart, mindmap, wireframe, etc.)
 * - Tag-based filtering and search
 * - Usage tracking for popularity ranking
 * - Official templates curated by administrators
 * - Workspace-scoped templates for team collaboration
 * - Soft delete for recovery and audit
 *
 * @example
 * ```typescript
 * const template = new CanvasTemplate();
 * template.name = 'Basic Flowchart';
 * template.category = 'flowchart';
 * template.canvasData = {
 *   nodes: [...],
 *   edges: [...],
 *   viewport: { x: 0, y: 0, zoom: 1 },
 * };
 * template.isPublic = true;
 * template.tags = ['flowchart', 'starter', 'diagram'];
 * ```
 */
@Entity('canvas_templates')
@Index(['category'])
@Index(['isPublic'])
@Index(['isOfficial'])
@Index(['workspaceId'])
@Index(['createdBy'])
@Index(['usageCount'])
@Index(['createdAt'])
// Note: GIN index for tags and canvasData created in migration
export class CanvasTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 100 })
  category: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  thumbnailUrl: string | null;

  @Column({
    type: 'jsonb',
    comment: 'Template canvas data including nodes, edges, and viewport',
  })
  canvasData: TemplateCanvasData;

  @Column({ type: 'boolean', default: false })
  isPublic: boolean;

  @Column({ type: 'boolean', default: false })
  isOfficial: boolean;

  @Column({ type: 'boolean', default: false })
  isPremium: boolean;

  @Column({ type: 'int', default: 0 })
  usageCount: number;

  @Column({ type: 'uuid' })
  createdBy: string;

  @Column({ type: 'uuid', nullable: true })
  workspaceId: string | null;

  @Column({ type: 'varchar', array: true, nullable: true })
  tags: string[] | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deletedAt: Date | null;

  // Relations
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'createdBy' })
  creator: User;

  @ManyToOne(() => Workspace, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Workspace | null;
}
