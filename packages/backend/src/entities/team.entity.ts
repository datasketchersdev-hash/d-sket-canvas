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
} from 'typeorm';
import { Workspace } from './workspace.entity';
import { TeamMember } from './team-member.entity';
import { CanvasPermission } from './canvas-permission.entity';
import { Invitation } from './invitation.entity';

/**
 * Team entity representing a collaborative group within a workspace
 * Teams allow grouping users for shared canvas permissions
 */
@Entity('teams')
@Index(['workspaceId'])
@Index(['createdAt'])
export class Team {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  // Relations
  @ManyToOne(() => Workspace, workspace => workspace.teams, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Workspace;

  @OneToMany(() => TeamMember, member => member.team)
  members: TeamMember[];

  @OneToMany(() => CanvasPermission, permission => permission.team)
  canvasPermissions: CanvasPermission[];

  @OneToMany(() => Invitation, invitation => invitation.team)
  invitations: Invitation[];
}
