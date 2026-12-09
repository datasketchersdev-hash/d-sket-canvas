import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  Check,
} from 'typeorm';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';
import { Team } from './team.entity';

/**
 * Canvas permission role enum
 */
export enum CanvasPermissionRole {
  OWNER = 'owner',
  EDITOR = 'editor',
  COMMENTER = 'commenter',
  VIEWER = 'viewer',
}

/**
 * CanvasPermission entity representing fine-grained access control for canvases
 * Permissions can be granted to individual users or to teams
 *
 * Note: Either user_id or team_id must be set (enforced by CHECK constraint)
 */
@Entity('canvas_permissions')
@Index(['canvasId'])
@Index(['userId'])
@Index(['teamId'])
@Index(['canvasId', 'userId'])
@Index(['canvasId', 'teamId'])
@Index('idx_canvas_permissions_granted_by', ['grantedBy'])
@Check(`"userId" IS NOT NULL OR "teamId" IS NOT NULL`)
export class CanvasPermission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  canvasId: string;

  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'uuid', nullable: true })
  teamId: string | null;

  @Column({
    type: 'enum',
    enum: CanvasPermissionRole,
    default: CanvasPermissionRole.VIEWER,
  })
  role: CanvasPermissionRole;

  @Column({ type: 'uuid' })
  grantedBy: string;

  @Column({ type: 'timestamp with time zone', default: () => 'NOW()' })
  grantedAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  expiresAt: Date | null;

  // Relations
  @ManyToOne(() => Canvas, canvas => canvas.permissions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'userId' })
  user: User | null;

  @ManyToOne(() => Team, team => team.canvasPermissions, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'teamId' })
  team: Team | null;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'grantedBy' })
  granter: User;
}
