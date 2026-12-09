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
 * Session entity for managing user authentication sessions
 *
 * Features:
 * - UUID-based identification
 * - Session token storage for validation
 * - User agent and IP tracking for security
 * - Expiration management
 * - Activity tracking for session refresh
 *
 * Security considerations:
 * - Tokens are stored as-is (hashing optional based on security requirements)
 * - IP and User-Agent stored for audit and anomaly detection
 * - Automatic cleanup via expiresAt index
 */
@Entity('sessions')
@Index(['userId'])
@Index(['token'])
@Index(['expiresAt'])
@Index(['userId', 'expiresAt'])
export class Session {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 512 })
  token: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ipAddress: string | null;

  /**
   * Digest of the full JWT refresh token (legacy sessions contain a bcrypt hash).
   * Used as DB fallback when Redis is unavailable (server restart recovery).
   * Null for sessions not managed by AuthService JWT flow.
   */
  @Column({ name: 'refresh_token_hash', type: 'text', nullable: true })
  refreshTokenHash: string | null;

  @Column({ type: 'timestamp with time zone' })
  lastActivityAt: Date;

  @Column({ type: 'timestamp with time zone' })
  expiresAt: Date;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => User, user => user.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
