import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Check,
} from 'typeorm';
import { User } from './user.entity';

/**
 * Credit entity representing user credit balance
 *
 * This entity tracks the credit balance for each user, including:
 * - Current balance available for AI generation
 * - Lifetime earned credits (purchases, bonuses, etc.)
 * - Lifetime spent credits (AI generations)
 * - Last top-up timestamp for rate limiting
 *
 * @remarks
 * - New users start with 100 free credits (handled by database trigger)
 * - One-to-one relationship with User entity
 * - Balance updates are atomic via database functions
 */
@Entity('credits')
@Index(['userId'], { unique: true })
@Check('"balance" >= 0')
@Check('"lifetimeEarned" >= 0')
@Check('"lifetimeSpent" >= 0')
export class Credit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /**
   * Current credit balance available for use
   * @default 100 - Free tier starting credits
   */
  @Column('integer', { default: 100 })
  balance: number;

  /**
   * Total credits earned over the account lifetime
   * Includes purchases, bonuses, referrals, and initial credits
   */
  @Column('integer', { default: 0 })
  lifetimeEarned: number;

  /**
   * Total credits spent over the account lifetime
   * Tracks all AI generation usage
   */
  @Column('integer', { default: 0 })
  lifetimeSpent: number;

  /**
   * Timestamp of the last credit top-up
   * Used for analytics and potential rate limiting
   */
  @Column('timestamp with time zone', { nullable: true })
  lastTopUpAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}
