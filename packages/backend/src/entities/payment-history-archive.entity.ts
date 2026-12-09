/**
 * PaymentHistoryArchive — compliance-grade permanent storage (#1150)
 *
 * When nightly cleanup runs (03:00 UTC) it moves PaymentHistoryEntry rows
 * from metadata.history[] that are either:
 *   - older than 90 days, OR
 *   - beyond the 50-entry cap per payment
 * into this table.  Rows are NEVER deleted — this is a regulatory requirement.
 *
 * Mirrors the canvas_history pattern (#1166) but for payment audit events.
 */

import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn } from 'typeorm';
import { PaymentHistoryEntry } from './payment.entity';

@Entity('payment_history_archive')
@Index(['paymentId', 'archivedAt'])
@Index(['paymentId', 'eventAt'])
@Index(['archivedAt'])
export class PaymentHistoryArchive {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /**
   * Reference to the originating Payment (no FK constraint — payment may be
   * soft-deleted while the archive must remain for compliance).
   */
  @Column('uuid')
  paymentId: string;

  /** The user who owns the payment — denormalised for quick audit queries */
  @Column('uuid')
  userId: string;

  /**
   * Original timestamp of the history entry (PaymentHistoryEntry.at).
   * Stored separately so archive queries can filter by event time without
   * parsing JSONB.
   */
  @Column({ type: 'timestamp with time zone' })
  eventAt: Date;

  /**
   * The archived PaymentHistoryEntry — stored as-is (immutable).
   */
  @Column('jsonb')
  entry: PaymentHistoryEntry;

  /**
   * Reason this row was moved to the archive:
   *   - 'age'  — entry was older than 90 days
   *   - 'cap'  — entry was beyond the 50-entry limit per payment
   */
  @Column({ type: 'varchar', length: 10 })
  archiveReason: 'age' | 'cap';

  /** Timestamp when this row was inserted into the archive */
  @CreateDateColumn({ type: 'timestamp with time zone' })
  archivedAt: Date;
}
