import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Workspace } from './workspace.entity';
import { BaseMember } from './base-member.entity';

/**
 * Workspace member role enum
 */
export enum WorkspaceMemberRole {
  OWNER = 'owner',
  ADMIN = 'admin',
  MEMBER = 'member',
  GUEST = 'guest',
}

/**
 * WorkspaceMember entity representing the relationship between users and workspaces
 */
@Entity('workspace_members')
@Index(['workspaceId', 'userId'], { unique: true })
@Index(['userId'])
@Index(['workspaceId'])
@Index('idx_workspace_members_invited_by', ['invitedBy'])
export class WorkspaceMember extends BaseMember {
  @Column({ type: 'uuid' })
  workspaceId: string;

  @Column({
    type: 'enum',
    enum: WorkspaceMemberRole,
    default: WorkspaceMemberRole.MEMBER,
  })
  role: WorkspaceMemberRole;

  @ManyToOne(() => Workspace, workspace => workspace.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspaceId' })
  workspace: Workspace;
}
