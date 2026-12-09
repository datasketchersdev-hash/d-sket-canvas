import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Team } from './team.entity';
import { BaseMember } from './base-member.entity';

/**
 * Team member role enum
 */
export enum TeamMemberRole {
  OWNER = 'owner',
  ADMIN = 'admin',
  MEMBER = 'member',
}

/**
 * TeamMember entity representing the relationship between users and teams
 */
@Entity('team_members')
@Index(['teamId', 'userId'], { unique: true })
@Index(['userId'])
@Index(['teamId'])
@Index('idx_team_members_invited_by', ['invitedBy'])
export class TeamMember extends BaseMember {
  @Column({ type: 'uuid' })
  teamId: string;

  @Column({
    type: 'enum',
    enum: TeamMemberRole,
    default: TeamMemberRole.MEMBER,
  })
  role: TeamMemberRole;

  @ManyToOne(() => Team, team => team.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'teamId' })
  team: Team;
}
