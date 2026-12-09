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
  Check,
} from 'typeorm';
import { Workspace } from './workspace.entity';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';

/**
 * Folder entity using Materialized Path pattern for hierarchical structure
 * Allows efficient tree queries and path-based navigation
 *
 * Path format: "/{parentId}/{parentId}/{currentId}/"
 * Example: "/root-uuid/parent-uuid/current-uuid/"
 *
 * Key features:
 * - Materialized path for efficient tree traversal
 * - Depth constraint (max 20 levels)
 * - Position for ordering siblings
 * - Soft delete support
 * - UI state persistence (is_expanded)
 */
@Entity('folders')
@Index(['workspaceId'])
@Index(['parentId'])
@Index(['path'])
@Index(['workspaceId', 'parentId', 'position'])
@Index(['workspaceId', 'name', 'parentId'])
@Index('idx_folders_created_by', ['createdBy'])
@Check('"depth" <= 20')
export class Folder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'uuid', nullable: true })
  parentId: string | null;

  /**
   * Materialized path for efficient tree queries
   * Format: /ancestor1/ancestor2/.../parent/
   * Root folders have path: /
   */
  @Column({ type: 'varchar', length: 2000, default: '/' })
  path: string;

  /**
   * Depth in the tree hierarchy (0 for root folders)
   * Calculated from path, cached for query efficiency
   * Constrained to max 20 levels
   */
  @Column({ type: 'int', default: 0 })
  depth: number;

  /**
   * Position for ordering within parent folder
   * Lower values appear first
   */
  @Column({ type: 'int', default: 0 })
  position: number;

  /**
   * Optional folder icon (emoji or icon identifier)
   */
  @Column({ type: 'varchar', length: 50, nullable: true })
  icon: string | null;

  /**
   * Optional folder icon URL — alias used by folder service layer (#917 OSS cleanup)
   */
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'iconUrl' })
  iconUrl: string | null;

  /**
   * Optional folder color in hex format (e.g., "#FF5733")
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  color: string | null;

  /**
   * Sort order for sibling ordering, used by folder service reorder logic
   */
  @Column({ type: 'int', default: 0, name: 'sortOrder' })
  sortOrder: number;

  /**
   * Whether the folder is archived (soft-hidden from default views)
   */
  @Column({ type: 'boolean', default: false, name: 'isArchived' })
  isArchived: boolean;

  /**
   * UI state: whether the folder is expanded in the tree view
   */
  @Column({ type: 'boolean', default: true })
  isExpanded: boolean;

  /**
   * User who created this folder
   */
  @Column({ type: 'uuid', nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  /**
   * Soft delete timestamp
   * When set, the folder and its contents are considered deleted
   */
  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deletedAt: Date | null;

  // Relations
  @ManyToOne(() => Workspace, workspace => workspace.folders, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Workspace;

  @ManyToOne(() => Folder, folder => folder.children, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'parentId' })
  parent: Folder | null;

  @OneToMany(() => Folder, folder => folder.parent)
  children: Folder[];

  @OneToMany(() => Canvas, canvas => canvas.folder)
  canvases: Canvas[];

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'createdBy' })
  creator: User | null;

  /**
   * Helper method to compute the full path including this folder
   */
  get fullPath(): string {
    return this.path + this.id + '/';
  }

  /**
   * Helper method to get ancestor IDs from path
   */
  get ancestorIds(): string[] {
    return this.path.split('/').filter(id => id.length > 0);
  }

  /**
   * Helper method to compute depth in the tree
   * Note: This is a computed value, prefer using the depth column for queries
   */
  get computedDepth(): number {
    return this.ancestorIds.length;
  }

  /**
   * Check if this folder is a descendant of another folder
   */
  isDescendantOf(folderId: string): boolean {
    return this.path.includes(`/${folderId}/`);
  }

  /**
   * Check if this folder is an ancestor of another folder
   */
  isAncestorOf(childPath: string): boolean {
    return childPath.startsWith(this.fullPath);
  }
}
