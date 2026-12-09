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
import { Canvas, CanvasNode, CanvasEdge } from './canvas.entity';

/**
 * Status of AI generation request
 */
export enum GenerationStatus {
  /** Request created, waiting to be processed */
  PENDING = 'pending',
  /** Currently being processed by AI provider */
  PROCESSING = 'processing',
  /** Successfully completed */
  COMPLETED = 'completed',
  /** Generation failed with error */
  FAILED = 'failed',
  /** Cancelled by user or system */
  CANCELLED = 'cancelled',
}

/**
 * Supported diagram types for AI generation
 */
export enum DiagramType {
  /** Mind map with central topic and branches */
  MINDMAP = 'mindmap',
  /** Flowchart with decision points and processes */
  FLOWCHART = 'flowchart',
  /** System architecture diagram */
  ARCHITECTURE = 'architecture',
  /** Timeline with chronological events */
  TIMELINE = 'timeline',
  /** Organizational hierarchy chart */
  ORGCHART = 'orgchart',
}

/**
 * Options for AI generation customization
 */
export interface GenerationOptions {
  /** Visual style of the generated diagram */
  style?: 'minimal' | 'detailed' | 'colorful';
  /** Maximum number of nodes to generate */
  maxNodes?: number;
  /** Output language for labels and text */
  language?: 'en' | 'ko' | 'ja';
  /** Include explanatory notes in nodes */
  includeNotes?: boolean;
  /** Custom color scheme override */
  colorScheme?: string[];
}

/**
 * Result of successful AI generation
 */
export interface GenerationResult {
  /** Generated canvas nodes */
  nodes: CanvasNode[];
  /** Generated canvas edges/connections */
  edges: CanvasEdge[];
  /** AI-generated summary of the diagram */
  summary?: string;
  /** Suggested title for the canvas */
  suggestedTitle?: string;
  /** Additional context or notes from AI */
  notes?: string;
}

/**
 * AIPrompt entity for tracking AI generation requests
 *
 * This entity stores:
 * - The user's prompt and generation options
 * - Processing status and timing information
 * - Token usage and credit consumption
 * - Generated results (nodes and edges)
 * - Error information for failed generations
 *
 * @remarks
 * - Each prompt can optionally be linked to a canvas
 * - Credits are deducted when status becomes COMPLETED
 * - Failed generations may receive partial refunds
 * - Token counts are used for analytics and cost tracking
 */
@Entity('ai_prompts')
@Index(['userId', 'createdAt'])
@Index(['canvasId'])
@Index(['status'])
@Index(['diagramType'])
@Index(['createdAt'])
export class AIPrompt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /**
   * Target canvas for the generated content
   * Null if creating a new canvas or standalone generation
   */
  @Column('uuid', { nullable: true })
  canvasId: string | null;

  @ManyToOne(() => Canvas, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'canvasId' })
  canvas: Canvas | null;

  /**
   * User's natural language prompt for generation
   */
  @Column('text')
  prompt: string;

  /**
   * Type of diagram to generate
   */
  @Column({ type: 'enum', enum: DiagramType })
  diagramType: DiagramType;

  /**
   * Generation customization options
   */
  @Column('jsonb', { nullable: true })
  options: GenerationOptions | null;

  /**
   * Current status of the generation request
   */
  @Column({
    type: 'enum',
    enum: GenerationStatus,
    default: GenerationStatus.PENDING,
  })
  status: GenerationStatus;

  /**
   * Generated result (nodes and edges)
   * Populated when status is COMPLETED
   */
  @Column('jsonb', { nullable: true })
  result: GenerationResult | null;

  /**
   * AI provider used for generation
   * @example 'claude', 'openai', 'gemini'
   */
  @Column('varchar', { length: 50, default: 'claude' })
  provider: string;

  /**
   * Number of input tokens consumed
   * Used for cost tracking and analytics
   */
  @Column('integer', { default: 0 })
  inputTokens: number;

  /**
   * Number of output tokens generated
   * Used for cost tracking and analytics
   */
  @Column('integer', { default: 0 })
  outputTokens: number;

  /**
   * Credits charged for this generation
   */
  @Column('integer', { default: 0 })
  creditsUsed: number;

  /**
   * Time taken for generation in milliseconds
   */
  @Column('integer', { default: 0 })
  durationMs: number;

  /**
   * Error message if generation failed
   */
  @Column('text', { nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  /**
   * Timestamp when generation completed (success or failure)
   */
  @Column('timestamp with time zone', { nullable: true })
  completedAt: Date | null;
}
