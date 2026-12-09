/**
 * PromptBuilderService (#1142-1 / #1172)
 *
 * Provider-agnostic prompt construction for canvas generation.
 * Wraps templates.ts functions into a NestJS injectable service,
 * enabling DI-based testing and future ConfigService integration.
 *
 * All LLM providers should use this service instead of importing
 * templates.ts directly — this keeps prompt logic centralized and
 * decouples providers from prompt implementation details.
 */

import { Injectable } from '@nestjs/common';
import {
  buildCompactSystemPrompt,
  getCompactDiagramInstructions,
  getCompactStyleInstructions,
  getCompactLanguageInstruction,
  COMPACT_SYSTEM_PROMPT,
} from './templates';
import type { CanvasJsonResponse, CanvasJsonNode, CanvasJsonEdge } from './templates';
import { DiagramType, DiagramStyle, DiagramLanguage } from '../providers/llm-provider.interface';

export interface PromptBuildOptions {
  diagramType: DiagramType;
  style?: DiagramStyle;
  language?: DiagramLanguage;
  maxNodes?: number;
}

@Injectable()
export class PromptBuilderService {
  /**
   * Build the full system prompt for canvas generation.
   * Combines base instructions + diagram type + style + language + limits.
   */
  buildSystemPrompt(options: PromptBuildOptions): string {
    return buildCompactSystemPrompt(
      options.diagramType,
      options.style,
      options.language,
      options.maxNodes,
    );
  }

  /**
   * Get just the base system prompt (no diagram-specific instructions).
   * Useful for chat/conversational AI that doesn't generate diagrams.
   */
  getBaseSystemPrompt(): string {
    return COMPACT_SYSTEM_PROMPT;
  }

  /**
   * Get diagram-specific instructions only.
   */
  getDiagramInstructions(diagramType: DiagramType): string {
    return getCompactDiagramInstructions(diagramType);
  }

  /**
   * Get style instructions only.
   */
  getStyleInstructions(style?: DiagramStyle): string {
    return getCompactStyleInstructions(style);
  }

  /**
   * Get language instructions only.
   */
  getLanguageInstruction(language?: DiagramLanguage): string {
    return getCompactLanguageInstruction(language);
  }

  /**
   * #1184: Build a structured pre-analysis prompt for sequence diagrams.
   * Pass 1 of 2-pass: extracts actors and message flow from short user input.
   * Output is JSON-only, fed to Pass 2 as structured context.
   */
  buildSequencePreAnalysis(userPrompt: string, language?: DiagramLanguage): string {
    const langHint =
      language === 'ko'
        ? 'Output actor names and message labels in Korean.'
        : language === 'ja'
          ? 'Output actor names and message labels in Japanese.'
          : '';
    return [
      'You are a sequence diagram analyst. Given a short description, identify the actors and message flow.',
      langHint,
      '',
      'Output ONLY valid JSON (no markdown fences, no commentary):',
      '{',
      '  "actors": [{"id":"a1","name":"<actor/system name>","role":"<user|service|database|external>","color":"<5|6|4|2>"}],',
      '  "messages": [{"from":"a1","to":"a2","label":"<action description>","isReturn":false}]',
      '}',
      '',
      'Rules:',
      '- Actors are NOUNS (systems/people): "User", "Auth Service", "Database" — NOT verbs',
      '- Minimum 3 actors for any non-trivial flow',
      '- Messages alternate between actors (request→response pattern)',
      '- isReturn=true for response messages going back to the caller',
      '- If prompt is very short, EXPAND with reasonable domain actors and flow',
      '',
      `User prompt: "${userPrompt}"`,
    ].join('\n');
  }

  /**
   * #1184: Build enhanced user prompt from pre-analysis result.
   * Pass 2 of 2-pass: uses structured actors/messages as context.
   */
  buildSequenceFromAnalysis(userPrompt: string, analysisJson: string): string {
    return [
      'Create a sequence diagram based on the following pre-analyzed structure:',
      '',
      analysisJson,
      '',
      `Original user request: "${userPrompt}"`,
      '',
      'Use the actors and messages above as the basis for your sequence diagram.',
      'Each actor becomes a sequence-participant node (y=0) with these REQUIRED fields:',
      '  - text: the display name (e.g., "User", "Auth Service")',
      '  - participantName: MUST equal the text value (the actor identifier)',
      '  - participantType: "actor" | "system" | "database" (based on the role)',
      'Example participant: {"type":"sequence-participant","text":"Auth Service","participantName":"Auth Service","participantType":"system"}',
      'Each message becomes a pair of nodes at the same y level in the respective actor columns.',
    ].join('\n');
  }

  /**
   * #1184: Check if a prompt needs 2-pass sequence expansion.
   * Short prompts without explicit actor keywords trigger expansion.
   */
  needsSequence2Pass(prompt: string, diagramType?: DiagramType): boolean {
    if (diagramType !== DiagramType.SEQUENCE) return false;

    // If prompt already contains explicit actor keywords, skip 2-pass
    const actorKeywords =
      /user|service|db|server|client|actor|system|서버|클라이언트|사용자|데이터베이스/i;
    if (actorKeywords.test(prompt)) return false;

    // Short prompts without actor keywords always trigger
    return true;
  }

  /**
   * Build a user prompt from the raw input prompt.
   * #1183: Adds diagram-type-specific prefixes for better LLM guidance.
   */
  buildUserPrompt(prompt: string, diagramType?: DiagramType): string {
    // #1183: For sequence diagrams, prepend actor naming guidance
    if (diagramType === DiagramType.SEQUENCE) {
      return [
        'IMPORTANT: Use sequence-participant nodes for actors with named text field.',
        'Each participant MUST have a clear system/actor name (e.g., "User", "Auth Service", "Database").',
        'Each sequence-participant node MUST include participantName (= text) and participantType ("actor"|"system"|"database").',
        'Example: {"type":"sequence-participant","text":"User","participantName":"User","participantType":"actor"}',
        'Messages flow BETWEEN different participants — never chain within the same column.',
        '',
        prompt,
      ].join('\n');
    }
    return prompt;
  }
}

// Re-export types for consumers that import from this module
export type { CanvasJsonResponse, CanvasJsonNode, CanvasJsonEdge };
