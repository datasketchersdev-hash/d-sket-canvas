import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

/**
 * Referral entity tracks each successful referral use.
 *
 * - One row per (referrer, referee) pair.
 * - refereeId is UNIQUE: a new user can only be referred once.
 * - credited: whether bonus credits have been granted to both parties.
 *   False initially; set to true after both credit grants succeed.
 */
@Entity('referrals')
@Index(['referrerId'])
export class Referral {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** User who owns the referral code */
  @Column({ type: 'uuid' })
  referrerId: string;

  /** New user who signed up with the referral code (UNIQUE: one referral per user) */
  @Column({ type: 'uuid', unique: true })
  refereeId: string;

  /** The referral code that was used */
  @Column({ type: 'varchar', length: 20 })
  referralCode: string;

  /** Credits granted to the referrer */
  @Column({ type: 'int', default: 50 })
  referrerCredits: number;

  /** Credits granted to the referee */
  @Column({ type: 'int', default: 50 })
  refereeCredits: number;

  /** Whether both credit grants have been applied */
  @Column({ type: 'boolean', default: false })
  credited: boolean;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'referrer_id' })
  referrer: User;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'referee_id' })
  referee: User;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}
