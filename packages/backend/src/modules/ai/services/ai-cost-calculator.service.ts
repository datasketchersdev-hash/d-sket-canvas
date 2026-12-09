import { Injectable } from '@nestjs/common';
import { DiagramType } from '../dto';
import { ModelTier } from '../providers';

/**
 * Credit estimation breakdown returned by estimateWithBreakdown
 */
export interface CreditEstimateBreakdown {
  baseCost: number;
  complexityCost: number;
  styleCost: number;
  promptLengthCost: number;
  total: number;
}

/**
 * Minimal DTO shape needed for cost estimation
 */
export interface CostEstimateInput {
  diagramType: string;
  maxNodes?: number | undefined;
  style?: string | undefined;
  prompt?: string | undefined;
  promptLength?: number | undefined;
}

/**
 * AiCostCalculator
 *
 * Centralises all credit-cost arithmetic for AI generation requests.
 * Extracted from AiService / AiController to apply the Single-Responsibility
 * Principle and make cost logic independently testable.
 */
@Injectable()
export class AiCostCalculator {
  /**
   * Get base cost for a diagram type.
   * Applies a model-tier multiplier so that estimates reflect the actual model used.
   */
  getBaseCost(diagramType: string, modelTier: ModelTier = 'standard'): number {
    const costs: Record<string, number> = {
      flowchart: 3,
      mindmap: 2,
      sequence: 4,
      erd: 4,
      architecture: 5,
      wireframe: 6,
      process: 3,
      orgchart: 3,
      timeline: 3,
      custom: 4,
      auto: 3,
    };
    const baseCost = costs[diagramType] ?? 4;

    const tierMultipliers: Record<ModelTier, number> = {
      fast: 0.5,
      standard: 1.0,
      premium: 1.5,
    };

    return Math.ceil(baseCost * tierMultipliers[modelTier]);
  }

  /**
   * Get complexity cost based on max nodes.
   */
  getComplexityCost(maxNodes: number): number {
    if (maxNodes <= 10) return 0;
    if (maxNodes <= 30) return 1;
    if (maxNodes <= 50) return 2;
    if (maxNodes <= 75) return 3;
    return 4;
  }

  /**
   * Get style cost.
   */
  getStyleCost(style: string): number {
    const costs: Record<string, number> = {
      minimal: 0,
      detailed: 2,
      colorful: 1,
      professional: 1,
      sketch: 1,
      dark: 0,
      light: 0,
    };
    return costs[style] ?? 0;
  }

  /**
   * Calculate credits from actual token usage and model tier.
   *
   * Model tier multipliers:
   * - fast:     0.5x  (Haiku is significantly cheaper)
   * - standard: 1.0x  (baseline)
   * - premium:  1.5x  (higher capacity / longer context)
   */
  calculateCredits(
    inputTokens: number,
    outputTokens: number,
    diagramType: DiagramType,
    modelTier: ModelTier = 'standard',
  ): number {
    // 1 credit per 1000 input tokens, 1 credit per 500 output tokens
    const inputCredits = Math.ceil(inputTokens / 1000);
    const outputCredits = Math.ceil(outputTokens / 500);
    const baseCredits = inputCredits + outputCredits;

    const premiumMultipliers: Partial<Record<DiagramType, number>> = {
      [DiagramType.ARCHITECTURE]: 1.5,
      [DiagramType.WIREFRAME]: 1.3,
      [DiagramType.SEQUENCE]: 1.2,
      [DiagramType.ERD]: 1.2,
    };
    const diagramMultiplier = premiumMultipliers[diagramType] ?? 1.0;

    const tierMultipliers: Record<ModelTier, number> = {
      fast: 0.5,
      standard: 1.0,
      premium: 1.5,
    };
    const tierMultiplier = tierMultipliers[modelTier];

    // Minimum 5 credits per generation
    return Math.max(5, Math.ceil(baseCredits * diagramMultiplier * tierMultiplier));
  }

  /**
   * Calculate estimated generation time in seconds.
   */
  calculateEstimatedTime(maxNodes: number, style?: string): number {
    const baseTime = 10; // Base 10 seconds
    const nodeTime = maxNodes * 0.5; // 0.5 seconds per node
    const styleMultiplier = style === 'detailed' ? 1.5 : 1;
    return Math.ceil((baseTime + nodeTime) * styleMultiplier);
  }

  /**
   * Calculate additional credit cost based on prompt length.
   *
   * Tiers:
   *  - 0–2000 chars:     +0 credits
   *  - 2001–5000 chars:  +2 credits
   *  - 5001–10000 chars: +5 credits
   */
  getPromptLengthCost(promptLength: number): number {
    if (promptLength <= 2000) return 0;
    if (promptLength <= 5000) return 2;
    return 5;
  }

  /**
   * Estimate total credits for a generation request (simple sum).
   */
  estimate(input: CostEstimateInput): number {
    const { total } = this.estimateWithBreakdown(input);
    return total;
  }

  /**
   * Estimate total credits with a full breakdown.
   */
  estimateWithBreakdown(input: CostEstimateInput): CreditEstimateBreakdown {
    const baseCost = this.getBaseCost(input.diagramType);
    const complexityCost = this.getComplexityCost(input.maxNodes ?? 30);
    const styleCost = input.style ? this.getStyleCost(input.style) : 0;
    const promptLength = input.promptLength ?? input.prompt?.length ?? 0;
    const promptLengthCost = this.getPromptLengthCost(promptLength);
    const total = baseCost + complexityCost + styleCost + promptLengthCost;

    return { baseCost, complexityCost, styleCost, promptLengthCost, total };
  }
}
