import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Workspace } from './workspace.entity';
import { Team } from './team.entity';
import { Canvas } from './canvas.entity';
import { User } from './user.entity';
import { WorkspaceMemberRole } from './workspace-member.entity';
import { TeamMemberRole } from './team-member.entity';
import { CanvasPermissionRole } from './canvas-permission.entity';

/**
 * Union of all possible invitation role values
 * depending on the invitation type (workspace / team / canvas)
 */
export type InvitationRole = WorkspaceMemberRole | TeamMemberRole | CanvasPermissionRole;

/**
 * Invitation entity representing pending invitations to workspaces, teams, or canvases
 */
@Entity('invitations')
@Index(['token'], { unique: true })
@Index(['email'])
@Index(['expiresAt'])
@Index(['workspaceId'])
@Index(['teamId'])
@Index(['canvasId'])
@Index('idx_invitations_invited_by', ['invitedBy'])
export class Invitation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  workspaceId: string | null;

  @Column({ type: 'uuid', nullable: true })
  teamId: string | null;

  @Column({ type: 'uuid', nullable: true })
  canvasId: string | null;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 50 })
  role: InvitationRole;

  @Column({ type: 'varchar', length: 100 })
  token: string;

  @Column({ type: 'uuid' })
  invitedBy: string;

  @Column({ type: 'timestamp with time zone' })
  expiresAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => Workspace, workspace => workspace.invitations, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Workspace | null;

  @ManyToOne(() => Team, team => team.invitations, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'teamId' })
  team: Team | null;

  @ManyToOne(() => Canvas, canvas => canvas.invitations, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas | null;

  @ManyToOne(() => User, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'invitedBy' })
  inviter: User;
}
