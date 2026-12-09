import { PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './user.entity';

/**
 * BaseMember
 *
 * Abstract base entity for membership records (TeamMember, WorkspaceMember).
 * Holds the columns and relations that are identical across both tables:
 *   - id, userId, joinedAt, invitedBy
 *   - user relation, inviter relation
 *
 * Concrete entities add their own FK (teamId / workspaceId), role enum,
 * parent relation, and table-level indexes.
 */
export abstract class BaseMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'timestamp with time zone', default: () => 'NOW()' })
  joinedAt: Date;

  @Column({ type: 'uuid', nullable: true })
  invitedBy: string | null;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'invitedBy' })
  inviter: User | null;
}
