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
 * RefreshToken entity for managing JWT refresh tokens
 *
 * Features:
 * - UUID-based identification
 * - Bcrypt-hashed token storage for security
 * - Token family tracking for rotation detection
 * - Revocation support for security incidents
 * - Token replacement tracking for rotation chain
 *
 * Token Rotation Strategy:
 * - Each token belongs to a "family" (initial token creates family)
 * - When rotated, new token references old token via replacedByTokenId
 * - If a revoked token is reused, entire family can be invalidated
 *
 * Security considerations:
 * - tokenHash: Bcrypt-hashed refresh token (never store raw tokens)
 * - family: UUID to track token lineage for rotation detection
 * - revokedAt: Timestamp for soft-revocation (enables audit trail)
 * - replacedByTokenId: Tracks token rotation chain
 */
@Entity('refresh_tokens')
@Index(['userId'])
@Index(['tokenHash'])
@Index(['family'])
@Index(['expiresAt'])
@Index(['userId', 'family'])
@Index(['userId', 'revokedAt'])
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 255 })
  tokenHash: string;

  @Column({ type: 'uuid' })
  family: string;

  @Column({ type: 'timestamp with time zone' })
  expiresAt: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  revokedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  replacedByTokenId: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  // Relations
  @ManyToOne(() => User, user => user.refreshTokens, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /**
   * Check if this refresh token has been revoked
   */
  isRevoked(): boolean {
    return this.revokedAt !== null;
  }

  /**
   * Check if this refresh token has expired
   */
  isExpired(): boolean {
    return new Date() > this.expiresAt;
  }

  /**
   * Check if this refresh token is still valid (not revoked and not expired)
   */
  isValid(): boolean {
    return !this.isRevoked() && !this.isExpired();
  }
}
