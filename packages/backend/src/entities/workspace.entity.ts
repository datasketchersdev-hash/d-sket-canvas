import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Folder } from './folder.entity';
import { Team } from './team.entity';
import { WorkspaceMember } from './workspace-member.entity';
import { Invitation } from './invitation.entity';

/**
 * Workspace settings
 */
export interface WorkspaceSettings {
  defaultCanvasSettings?: {
    gridEnabled?: boolean;
    gridSize?: number;
    snapToGrid?: boolean;
    showMinimap?: boolean;
    theme?: 'light' | 'dark' | 'auto';
  };
  branding?: {
    logoUrl?: string;
    primaryColor?: string;
  };
  features?: {
    publicSharing?: boolean;
    aiGeneration?: boolean;
    collaboration?: boolean;
  };
}

/**
 * Workspace entity representing a collection of folders and canvases
 * Workspaces provide organizational hierarchy for users
 */
@Entity('workspaces')
@Index(['ownerId'])
@Index(['createdAt'])
@Index(['name', 'ownerId'])
@Index(['slug'], { unique: true })
export class Workspace {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 100 })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'uuid' })
  ownerId: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  logoUrl: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  iconUrl: string | null;

  @Column({
    type: 'jsonb',
    default: {
      features: {
        publicSharing: true,
        aiGeneration: true,
        collaboration: true,
      },
    },
  })
  settings: WorkspaceSettings;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deletedAt: Date | null;

  // Relations
  @ManyToOne(() => User, user => user.workspaces, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ownerId' })
  owner: User;

  @OneToMany(() => Folder, folder => folder.workspace)
  folders: Folder[];

  @OneToMany(() => Team, team => team.workspace)
  teams: Team[];

  @OneToMany(() => WorkspaceMember, member => member.workspace)
  members: WorkspaceMember[];

  @OneToMany(() => Invitation, invitation => invitation.workspace)
  invitations: Invitation[];
}
