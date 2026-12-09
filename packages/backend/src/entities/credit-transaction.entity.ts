import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

/**
 * Credit transaction type enum
 */
export enum CreditTransactionType {
  DEDUCTION = 'deduction',
  ADDITION = 'addition',
  PURCHASE = 'purchase',
  REFUND = 'refund',
  SUBSCRIPTION = 'subscription',
  BONUS = 'bonus',
  EXPIRED = 'expired',
}

/**
 * CreditTransaction entity for tracking all credit movements
 *
 * Immutable audit trail: transactions are never updated or deleted.
 * - amount: positive for credit, negative for debit
 * - balanceAfter: snapshot of balance after transaction
 */
@Entity('credit_transactions')
@Index(['userId', 'createdAt'])
@Index(['type'])
@Index(['createdAt'])
export class CreditTransaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'varchar', length: 50 })
  type: CreditTransactionType;

  @Column('integer')
  amount: number;

  @Column('integer')
  balanceAfter: number;

  @Column('varchar', { length: 500, name: 'description' })
  reason: string;

  @Column('jsonb', { nullable: true })
  metadata: Record<string, unknown> | null;

  @Column('uuid', { nullable: true, name: 'relatedEntityId' })
  referenceId: string | null;

  @Column('varchar', { length: 100, nullable: true })
  referenceType: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;
}
