/**
 * LLM Provider Interface
 *
 * Abstracts different LLM providers (Claude, OpenAI, etc.) for canvas generation.
 * Provides a unified interface for generating canvas elements using AI.
 */

import { CanvasNode, CanvasEdge } from '../../../entities';

/**
 * Supported diagram types for canvas generation
 */
export enum DiagramType {
  MINDMAP = 'mindmap',
  FLOWCHART = 'flowchart',
  ARCHITECTURE = 'architecture',
  TIMELINE = 'timeline',
  ORGCHART = 'orgchart',
  SEQUENCE = 'sequence',
  ERD = 'erd',
  WIREFRAME = 'wireframe',
  PROCESS = 'process',
  CUSTOM = 'custom',
  AUTO = 'auto',
}

/**
 * Supported visual styles for generated diagrams
 */
export enum DiagramStyle {
  MINIMAL = 'minimal',
  DETAILED = 'detailed',
  COLORFUL = 'colorful',
  PROFESSIONAL = 'professional',
  SKETCH = 'sketch',
  DARK = 'dark',
  LIGHT = 'light',
}

/**
 * Supported languages for diagram generation
 */
export enum DiagramLanguage {
  EN = 'en',
  KO = 'ko',
  JA = 'ja',
  ZH = 'zh',
  ES = 'es',
  FR = 'fr',
  DE = 'de',
}

/**
 * Model tier for AI generation
 * - fast: Uses a lightweight model (e.g. Haiku) for simple, low-node diagrams
 * - standard: Default tier using the standard model (e.g. Sonnet)
 * - premium: Uses a high-capacity model configuration for complex diagrams
 */
export type ModelTier = 'fast' | 'standard' | 'premium';

/**
 * Options for canvas generation
 */
export interface GenerateOptions {
  /** Type of diagram to generate */
  diagramType: DiagramType;

  /** Visual style of the diagram */
  style?: DiagramStyle | undefined;

  /** Maximum number of nodes to generate */
  maxNodes?: number | undefined;

  /** Language for generated text content */
  language?: DiagramLanguage | undefined;

  /** Additional context or constraints */
  context?: string | undefined;

  /** User's previous canvas state for continuation */
  existingNodes?: CanvasNode[] | undefined;
  existingEdges?: CanvasEdge[] | undefined;

  /** AbortSignal for cancellation support */
  signal?: AbortSignal | undefined;

  /** Model tier to use for generation (auto-selected if not specified) */
  modelTier?: ModelTier | undefined;

  /** #1183: Internal flag — prevents infinite retry loop for sequence fix */
  _isRetry?: boolean | undefined;
}

/**
 * Types of chunks emitted during generation
 */
export enum GenerateChunkType {
  /** AI is thinking/reasoning about the request */
  THINKING = 'thinking',

  /** A new node has been generated */
  NODE = 'node',

  /** A new edge has been generated */
  EDGE = 'edge',

  /** Generation is complete */
  COMPLETE = 'complete',

  /** An error occurred */
  ERROR = 'error',

  /** Progress update */
  PROGRESS = 'progress',
}

/**
 * Chunk emitted during streaming generation
 */
export interface GenerateChunk {
  /** Type of the chunk */
  type: GenerateChunkType;

  /** Chunk data (varies by type) */
  data: GenerateChunkData;

  /** Timestamp of when the chunk was generated */
  timestamp: Date;
}

/**
 * Data payload for different chunk types
 */
export type GenerateChunkData =
  | ThinkingChunkData
  | NodeChunkData
  | EdgeChunkData
  | CompleteChunkData
  | ErrorChunkData
  | ProgressChunkData;

export interface ThinkingChunkData {
  type: 'thinking';
  content: string;
}

export interface NodeChunkData {
  type: 'node';
  node: CanvasNode;
}

export interface EdgeChunkData {
  type: 'edge';
  edge: CanvasEdge;
}

export interface CompleteChunkData {
  type: 'complete';
  summary: string;
  totalNodes: number;
  totalEdges: number;
  tokensUsed: TokenUsage;
  detectedType?: string | undefined;
  /** #948: Model ID used for generation (e.g. "claude-sonnet-4-20250514", "gpt-4o") */
  modelId?: string | undefined;
  /** #948: Provider name (e.g. "claude", "openai", "gemini") */
  providerName?: string | undefined;
}

export interface ErrorChunkData {
  type: 'error';
  code: string;
  message: string;
  recoverable: boolean;
}

export interface ProgressChunkData {
  type: 'progress';
  current: number;
  total: number;
  message: string;
}

/**
 * Token usage information for credit calculation
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

/**
 * Result of credit estimation
 */
export interface CreditEstimate {
  /** Estimated credits required */
  credits: number;

  /** Breakdown of the estimation */
  breakdown: {
    baseCredits: number;
    complexityMultiplier: number;
    diagramTypeMultiplier: number;
  };

  /** Whether the estimate is approximate */
  isApproximate: boolean;
}

/**
 * Provider health status
 */
export interface ProviderHealth {
  isHealthy: boolean;
  latencyMs?: number;
  errorMessage?: string;
  lastChecked: Date;
}

/**
 * LLM Provider interface
 *
 * All LLM providers must implement this interface to be used
 * in the canvas generation system.
 */
/** #63: Vision analysis result */
export interface VisionAnalysisResult {
  description: string;
  suggestions: string[];
  detectedElements: string[];
  tokensUsed: TokenUsage;
}

export interface LLMProvider {
  /** Unique name of the provider */
  readonly name: string;

  /** Provider display name */
  readonly displayName: string;

  /** Whether the provider is available/configured */
  readonly isAvailable: boolean;

  /**
   * Generate canvas elements from a prompt.
   *
   * ## Coordinate Responsibility (#1142)
   * Providers MUST output x=0, y=0 for all nodes. The LayoutService is solely
   * responsible for computing final positions (TreeLayout, RadialLayout, etc.).
   * Providers supply width/height hints for layout algorithms. Do NOT request
   * coordinates from the LLM — this keeps provider implementations simple and
   * ensures consistent layout regardless of which provider is used.
   */
  generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk>;

  /**
   * Estimate credits required for generation
   */
  estimateCredits(prompt: string, options: GenerateOptions): CreditEstimate;

  /**
   * Check provider health status
   */
  checkHealth(): Promise<ProviderHealth>;

  /**
   * #63: Analyze an image using vision capabilities.
   * Optional — providers without vision support return undefined.
   */
  analyzeImage?(
    imageBase64: string,
    prompt: string,
    language?: string,
  ): Promise<VisionAnalysisResult>;
}

/**
 * Abstract base class for LLM providers
 * Provides common functionality for all providers
 */
export abstract class BaseLLMProvider implements LLMProvider {
  abstract readonly name: string;
  abstract readonly displayName: string;
  abstract readonly isAvailable: boolean;

  abstract generateCanvas(prompt: string, options: GenerateOptions): AsyncGenerator<GenerateChunk>;

  /**
   * Default credit estimation based on prompt length and options
   */
  estimateCredits(prompt: string, options: GenerateOptions): CreditEstimate {
    // Base estimation: 1 credit per 100 characters
    const baseCredits = Math.ceil(prompt.length / 100);

    // Diagram type multipliers
    const diagramMultipliers: Record<DiagramType, number> = {
      [DiagramType.MINDMAP]: 1.0,
      [DiagramType.FLOWCHART]: 1.2,
      [DiagramType.ARCHITECTURE]: 1.5,
      [DiagramType.TIMELINE]: 1.1,
      [DiagramType.ORGCHART]: 1.2,
      [DiagramType.SEQUENCE]: 1.3,
      [DiagramType.ERD]: 1.3,
      [DiagramType.WIREFRAME]: 1.4,
      [DiagramType.PROCESS]: 1.2,
      [DiagramType.CUSTOM]: 1.0,
      [DiagramType.AUTO]: 1.2,
    };

    // Complexity multiplier based on max nodes
    const complexityMultiplier =
      options.maxNodes && options.maxNodes > 20
        ? 1.5
        : options.maxNodes && options.maxNodes > 10
          ? 1.2
          : 1.0;

    const diagramTypeMultiplier = diagramMultipliers[options.diagramType] || 1.0;

    const estimatedCredits = Math.max(
      5, // Minimum 5 credits
      Math.ceil(baseCredits * complexityMultiplier * diagramTypeMultiplier),
    );

    return {
      credits: estimatedCredits,
      breakdown: {
        baseCredits,
        complexityMultiplier,
        diagramTypeMultiplier,
      },
      isApproximate: true,
    };
  }

  abstract checkHealth(): Promise<ProviderHealth>;

  /**
   * Create a thinking chunk
   */
  protected createThinkingChunk(content: string): GenerateChunk {
    return {
      type: GenerateChunkType.THINKING,
      data: { type: 'thinking', content },
      timestamp: new Date(),
    };
  }

  /**
   * Create a node chunk
   */
  protected createNodeChunk(node: CanvasNode): GenerateChunk {
    return {
      type: GenerateChunkType.NODE,
      data: { type: 'node', node },
      timestamp: new Date(),
    };
  }

  /**
   * Create an edge chunk
   */
  protected createEdgeChunk(edge: CanvasEdge): GenerateChunk {
    return {
      type: GenerateChunkType.EDGE,
      data: { type: 'edge', edge },
      timestamp: new Date(),
    };
  }

  /**
   * Create a complete chunk
   */
  protected createCompleteChunk(
    summary: string,
    totalNodes: number,
    totalEdges: number,
    tokensUsed: TokenUsage,
    detectedType?: string,
    modelId?: string,
    providerName?: string,
  ): GenerateChunk {
    return {
      type: GenerateChunkType.COMPLETE,
      data: {
        type: 'complete',
        summary,
        totalNodes,
        totalEdges,
        tokensUsed,
        detectedType,
        modelId,
        providerName,
      },
      timestamp: new Date(),
    };
  }

  /**
   * Create an error chunk
   */
  protected createErrorChunk(code: string, message: string, recoverable = false): GenerateChunk {
    return {
      type: GenerateChunkType.ERROR,
      data: { type: 'error', code, message, recoverable },
      timestamp: new Date(),
    };
  }

  /**
   * Create a progress chunk
   */
  protected createProgressChunk(current: number, total: number, message: string): GenerateChunk {
    return {
      type: GenerateChunkType.PROGRESS,
      data: { type: 'progress', current, total, message },
      timestamp: new Date(),
    };
  }
}
