/**
 * Prompts Module Index
 *
 * Exports prompt templates and services.
 */

// Templates (compact system only)
export {
  CanvasJsonNode,
  CanvasJsonEdge,
  CanvasJsonResponse,
  COMPACT_SYSTEM_PROMPT,
  getCompactDiagramInstructions,
  getCompactStyleInstructions,
  getCompactLanguageInstruction,
  buildCompactSystemPrompt,
} from './templates';

// Prompt service
export { PromptService } from './prompt.service';
