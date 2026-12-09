import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  VersionColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Folder } from './folder.entity';
import { CanvasPermission } from './canvas-permission.entity';
import { Invitation } from './invitation.entity';
import { ShareLink } from './share-link.entity';

/**
 * Canvas status enum
 */
export enum CanvasStatus {
  ACTIVE = 'active',
  ARCHIVED = 'archived',
  DELETED = 'deleted',
}

/**
 * JSON Canvas Node type according to JSON Canvas 1.0 spec
 * @see https://jsoncanvas.org/
 */
export interface MeetingTurn {
  excerpt?: string;
  id: string;
  startMs: number;
  text: string;
  speakerId: string | null;
  speakerName: string | null;
}

export interface CanvasMeetingAgenda {
  kind: 'topic' | 'detail' | 'check' | 'insight';
  tone: 'cyan' | 'violet';
  note?: { implication: string; rationale: string; question: string; refs: string[] };
}

export interface CanvasNode {
  id: string;
  type:
    | 'text'
    | 'file'
    | 'link'
    | 'group'
    | 'sticky'
    | 'embed'
    | 'markdown'
    | 'erd-entity'
    | 'flowchart-decision'
    | 'flowchart-start'
    | 'flowchart-end'
    | 'flowchart-process'
    | 'mindmap-root'
    | 'mindmap-branch'
    | 'mindmap-leaf'
    | 'sequence-participant'
    | 'org-profile'
    | 'timeline-event'
    | 'timeline-milestone';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: '1' | '2' | '3' | '4' | '5' | '6' | string | undefined;
  // Text node specific
  text?: string | undefined;
  // File node specific
  file?: string | undefined;
  subpath?: string | undefined;
  // Link node specific
  url?: string | undefined;
  // Group node specific
  label?: string | undefined;
  background?: string | undefined;
  backgroundStyle?: 'cover' | 'ratio' | 'repeat' | undefined;
  role?: string | undefined;
  diagramRole?: string | undefined;
  status?: string | undefined;
  depth?: number | undefined;
  mindmapLevel?: 'root' | 'branch' | 'leaf' | undefined;
  sourceTranscriptIds?: string[] | undefined;
  speakerTurns?: MeetingTurn[] | undefined;
  sourceQuote?: string | undefined;
  meetingAgenda?: CanvasMeetingAgenda | undefined;
  // Sequence diagram participant node specific
  participantName?: string | null | undefined;
  participantType?: string | null | undefined;
}

/**
 * JSON Canvas Edge type according to JSON Canvas 1.0 spec
 */
export interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left' | undefined;
  toSide?: 'top' | 'right' | 'bottom' | 'left' | undefined;
  fromEnd?: 'none' | 'arrow' | undefined;
  toEnd?: 'none' | 'arrow' | undefined;
  color?: string | undefined;
  label?: string | undefined;
  /** Edge rendering type hint for the frontend (e.g., 'straight' for sequence diagrams) */
  edgeType?: 'bezier' | 'straight' | 'smoothstep' | 'step' | undefined;
  relation?: string | undefined;
  diagramMode?: string | undefined;
  /** Whether the edge should be rendered as a dashed line (e.g., return/response arrows) */
  dashed?: boolean | undefined;
  /** Line style — FE-001: solid / dotted / dashed (replaces dashed boolean) */
  lineStyle?: 'solid' | 'dotted' | 'dashed' | undefined;
  /** Line width — FE-001: thin(1px) / medium(2px) / thick(4px) */
  lineWidth?: 'thin' | 'medium' | 'thick' | undefined;
  /** Arrow direction — FE-001: none(─) / forward(→) / both(↔) */
  direction?: 'none' | 'forward' | 'both' | undefined;
}

/**
 * Canvas viewport state
 */
export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Canvas settings
 */
export interface CanvasSettings {
  gridEnabled?: boolean;
  gridSize?: number;
  snapToGrid?: boolean;
  showMinimap?: boolean;
  defaultNodeWidth?: number;
  defaultNodeHeight?: number;
  theme?: 'light' | 'dark' | 'auto';
}

/**
 * Canvas entity representing a visual canvas document
 * Compatible with JSON Canvas 1.0 specification for Obsidian integration
 */
@Entity('canvases')
@Index(['ownerId', 'status'])
@Index(['folderId'])
@Index(['folderId', 'position'])
@Index(['updatedAt'])
@Index(['publicSlug'], { unique: true, where: '"publicSlug" IS NOT NULL' })
@Index(['isPublic'])
// Note: GIN indexes for JSONB columns (nodes, edges) are created in migration files
export class Canvas {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'uuid' })
  ownerId: string;

  @Column({ type: 'uuid', nullable: true })
  folderId: string | null;

  /**
   * Position for ordering within folder
   * Lower values appear first
   */
  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ type: 'jsonb', default: [] })
  nodes: CanvasNode[];

  @Column({ type: 'jsonb', default: [] })
  edges: CanvasEdge[];

  @Column({
    type: 'jsonb',
    default: { x: 0, y: 0, zoom: 1 },
  })
  viewport: CanvasViewport;

  @Column({
    type: 'jsonb',
    default: {
      gridEnabled: true,
      gridSize: 20,
      snapToGrid: false,
      showMinimap: false,
      defaultNodeWidth: 250,
      defaultNodeHeight: 120,
      theme: 'auto',
    },
  })
  settings: CanvasSettings;

  @Column({
    type: 'enum',
    enum: CanvasStatus,
    default: CanvasStatus.ACTIVE,
  })
  status: CanvasStatus;

  @Column({ type: 'boolean', default: false })
  isPublic: boolean;

  @Column({ type: 'varchar', length: 100, nullable: true })
  publicSlug: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  thumbnailUrl: string | null;

  /**
   * Optimistic locking version counter.
   * #1167: @VersionColumn() lets TypeORM auto-increment this on every save()
   * and throw OptimisticLockVersionMismatchError when two concurrent saves
   * attempt to overwrite the same version (e.g., simultaneous canvas restore).
   * The underlying DB column is unchanged (int, was already named 'version').
   */
  @VersionColumn()
  version: number;

  @Column({ type: 'timestamp with time zone', nullable: true })
  lastSyncedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => User, user => user.canvases, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ownerId' })
  owner: User;

  @ManyToOne(() => Folder, folder => folder.canvases, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'folderId' })
  folder: Folder | null;

  @OneToMany(() => CanvasPermission, permission => permission.canvas)
  permissions: CanvasPermission[];

  @OneToMany(() => Invitation, invitation => invitation.canvas)
  invitations: Invitation[];

  @OneToMany(() => ShareLink, shareLink => shareLink.canvas)
  shareLinks: ShareLink[];
}
