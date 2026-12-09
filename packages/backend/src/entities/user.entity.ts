import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { Canvas } from './canvas.entity';
import { Workspace } from './workspace.entity';
import { Session } from './session.entity';
import { RefreshToken } from './refresh-token.entity';

/**
 * Speech recognition language setting
 */
export enum SpeechLanguage {
  KO = 'ko',
  EN = 'en',
  JA = 'ja',
}

/**
 * OAuth Provider types supported by the application
 */
export enum AuthProvider {
  LOCAL = 'local',
  GOOGLE = 'google',
  GITHUB = 'github',
  KAKAO = 'kakao',
}

/**
 * User entity representing authenticated users
 * Supports multiple OAuth providers for authentication
 */
@Entity('users')
@Index(['email'], { unique: true })
@Index(['provider', 'providerId'], { unique: true, where: '"providerId" IS NOT NULL' })
@Index(['createdAt'])
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', nullable: true })
  avatar: string | null; // text: Google CDN URL 길이 무제한 (BE-AUTH-AVATAR-001)

  @Column({
    type: 'enum',
    enum: AuthProvider,
    default: AuthProvider.LOCAL,
  })
  provider: AuthProvider;

  @Column({ type: 'varchar', length: 255, nullable: true })
  providerId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, select: false })
  passwordHash: string | null;

  @Column({ type: 'boolean', default: false })
  emailVerified: boolean;

  @Column({ type: 'int', default: 100 })
  credits: number;

  @Column({ type: 'jsonb', default: {} })
  preferences: {
    theme?: 'light' | 'dark' | 'system';
    language?: string;
    notifications?: {
      email?: boolean;
      push?: boolean;
    };
    aiPromptStrategy?: 'summarize' | 'raw';
    termsAcceptance?: { version: string; acceptedAt: string };
    /** #109: Onboarding progress tracking */
    onboarding?: {
      workspaceCreated?: boolean;
      firstCanvasCreated?: boolean;
      tutorialCompleted?: boolean;
      coachMarks?: Record<string, boolean>;
      completedAt?: string;
    };
  };

  @Column({
    type: 'enum',
    enum: SpeechLanguage,
    default: SpeechLanguage.KO,
  })
  speechLanguage: SpeechLanguage;

  /** #109: True once the user has completed the onboarding flow */
  @Column({ type: 'boolean', default: false })
  hasCompletedOnboarding: boolean;

  /** Unique referral code for sharing (generated on first use) */
  @Column({ type: 'varchar', length: 20, nullable: true, unique: true })
  referralCode: string | null;

  /** Referral code used when this user signed up (for duplicate-use prevention) */
  @Column({ type: 'varchar', length: 20, nullable: true })
  referredBy: string | null;

  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  // Relations
  @OneToMany(() => Canvas, canvas => canvas.owner)
  canvases: Canvas[];

  @OneToMany(() => Workspace, workspace => workspace.owner)
  workspaces: Workspace[];

  @OneToMany(() => Session, session => session.user)
  sessions: Session[];

  @OneToMany(() => RefreshToken, refreshToken => refreshToken.user)
  refreshTokens: RefreshToken[];
}
