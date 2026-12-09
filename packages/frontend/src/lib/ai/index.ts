/**
 * @module ai
 * @description AI Diagram SDK public API barrel export.
 *
 * This file defines the public surface of the AI diagram layout engine.
 * When extracting to `@d-sket/ai-diagram-sdk`, this barrel export becomes
 * the package entry point.
 *
 * ## SDK-bound exports (generic, framework-agnostic)
 * - Layout engine: {@link applyDiagramLayout}, {@link LayoutResult}
 * - Streaming helpers: {@link getTempStreamingPosition}
 * - Placement utilities: {@link computePlacementOffset}, {@link computeFinalPlacementOffset}
 *
 * ## Application-specific exports (NOT part of SDK)
 * - Provider/model registry: {@link providerModels}
 *
 * @see https://git.data-sketchers.dev/d-sket/core/d-sket-canvas/-/issues/918
 */

// ─── SDK Public API (layout engine) ─────────────────────────────────────────

export {
  applyDiagramLayout,
  getTempStreamingPosition,
  computePlacementOffset,
  computeFinalPlacementOffset,
} from './diagramLayout';

export type { LayoutResult } from './diagramLayout';

// ─── Application-specific (NOT SDK) ─────────────────────────────────────────

export {
  PROVIDER_MODELS,
  PROVIDER_INFO,
  ALL_PROVIDERS,
  getDefaultModel,
} from './providerModels';

export type {
  AIProvider,
  ModelInfo,
  ModelCapabilities,
} from './providerModels';
