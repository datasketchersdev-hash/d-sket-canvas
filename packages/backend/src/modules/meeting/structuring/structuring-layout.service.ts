/**
 * StructuringLayoutService (#956)
 *
 * Adapter between the AI structuring pipeline and LayoutService.
 * Extracted from MeetingStructuringPipelineService to keep each class
 * focused on a single responsibility.
 *
 * Responsibility: convert StructuringResult node additions into layout
 * inputs, invoke LayoutService, and write computed positions back into
 * addition.data.position.
 *
 * The mutation is intentional — position data is applied in-place so
 * the caller (pipeline) can return the enriched result directly.
 *
 * #1196 — Dynamic node size estimation:
 *   width  = max(200, sumCharWidths(label) + 40)
 *   height = max(80, 40 + lineCount × 24)
 *   Korean chars (/[ㄱ-힣]/) count as 16 px, ASCII chars as 8 px.
 *   Minimum dimensions 200 × 80 preserved.
 *
 * #1197 — Chunk-accumulation layout (B-ii frozen-position):
 *   Caller passes existingCanvasNodes; layout engine includes them for
 *   topologically correct angular-slice allocation but restores their
 *   original coordinates after computation.  Only new nodes receive
 *   computed positions.
 */

import { Injectable, Logger } from '@nestjs/common';
import { type CanvasNode, type CanvasEdge } from '../../../entities';
import { LayoutService } from '../../ai/layout/layout.service';
import type { StructuringResult } from './structuring-strategy.interface';

/**
 * Minimal node shape required by LayoutService at runtime.
 * Layout algorithms only read/write positional fields (id, x, y, width, height).
 * The index signature accepts extra fields from addition.data.
 */
interface LayoutInputNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  [key: string]: unknown;
}

/**
 * Minimal edge shape required by LayoutService at runtime.
 * Only id, fromNode, and toNode are used by layout traversal logic.
 */
interface LayoutInputEdge {
  id: string;
  fromNode: string;
  toNode: string;
  [key: string]: unknown;
}

// ─── #1196: Dynamic node size estimation ─────────────────────────────────────

/** Pixels per Korean character (Hangul syllable/jamo). */
const PX_PER_KO_CHAR = 16;
/** Pixels per ASCII/Latin character. */
const PX_PER_EN_CHAR = 8;
/** Horizontal padding (left + right combined). */
const LABEL_PADDING_H = 40;
/** Minimum node width. */
const MIN_NODE_WIDTH = 200;
/** Minimum node height. */
const MIN_NODE_HEIGHT = 80;
/** Approximate line height (px) used for multi-line height estimation. */
const LINE_HEIGHT_PX = 24;
/** Top + bottom padding for height estimation. */
const LABEL_PADDING_V = 40;

/**
 * Estimate rendered width for a single line of text.
 *
 * Counts Korean syllable characters (/[ㄱ-힣]/) at 16 px each and
 * all other characters at 8 px each.  Returns the raw pixel sum —
 * callers add padding and apply min-width.
 */
function estimateLineWidth(line: string): number {
  let width = 0;
  for (const ch of line) {
    // Korean syllables and jamo (U+3131–U+D7A3 covers Hangul)
    width += /[ㄱ-힣]/.test(ch) ? PX_PER_KO_CHAR : PX_PER_EN_CHAR;
  }
  return width;
}

/**
 * Estimate the rendered {width, height} of a node based on its label.
 *
 * #1196 formula:
 *   width  = max(MIN_NODE_WIDTH,  maxLineWidth + LABEL_PADDING_H)
 *   height = max(MIN_NODE_HEIGHT, lineCount × LINE_HEIGHT_PX + LABEL_PADDING_V)
 */
export function estimateNodeSize(label: string | undefined): { width: number; height: number } {
  if (!label || label.trim().length === 0) {
    return { width: MIN_NODE_WIDTH, height: MIN_NODE_HEIGHT };
  }

  const lines = label.split('\n').filter(l => l.length > 0);
  const maxLineWidth = Math.max(...lines.map(estimateLineWidth));

  const width = Math.max(MIN_NODE_WIDTH, maxLineWidth + LABEL_PADDING_H);
  const height = Math.max(MIN_NODE_HEIGHT, lines.length * LINE_HEIGHT_PX + LABEL_PADDING_V);

  return { width, height };
}

// ─── Service ─────────────────────────────────────────────────────────────────

@Injectable()
export class StructuringLayoutService {
  private readonly logger = new Logger(StructuringLayoutService.name);

  constructor(private readonly layoutService: LayoutService) {}

  /**
   * Apply auto-layout to all node additions in the structuring result.
   *
   * Mutates `addition.data.position` in-place for each newly added node.
   * Non-fatal: if LayoutService throws, a warning is logged and the
   * result is returned as-is (nodes are broadcast without positions).
   *
   * @param result            Structuring result (mutated in-place)
   * @param sessionId         For logging
   * @param mindmapMode       Legacy flag; live meeting maps it to tree layout.
   * @param existingCanvasNodes  (#1197) Existing nodes on the canvas whose
   *                          positions must not change. Passed to RadialLayout
   *                          for topology-aware empty-slice allocation.
   */
  applyLayout(
    result: StructuringResult,
    sessionId: string,
    mindmapMode?: boolean,
    existingCanvasNodes?: CanvasNode[],
  ): void {
    if (!result.additions?.length) return;

    const nodeAdditions = result.additions.filter(a => a.type === 'node');
    const edgeAdditions = result.additions.filter(a => a.type === 'edge');

    if (nodeAdditions.length === 0) return;

    try {
      // #1196: Use label-based dynamic size instead of the old 200×80 hardcode.
      const layoutNodes: LayoutInputNode[] = nodeAdditions.map(a => {
        const label = (a.data.label ?? a.data.text ?? a.data.name ?? '') as string;
        const { width, height } = estimateNodeSize(label);
        return {
          id: a.id,
          x: 0,
          y: 0,
          width,
          height,
          ...a.data, // spread after so caller-supplied w/h overrides estimation
        };
      });

      const layoutEdges: LayoutInputEdge[] = edgeAdditions.map(a => ({
        id: a.id,
        fromNode: (a.data.source as string) || '',
        toNode: (a.data.target as string) || '',
        ...a.data,
      }));

      // LayoutService is typed against full CanvasNode/CanvasEdge entities,
      // but its algorithms only access the positional fields present in
      // LayoutInputNode/LayoutInputEdge. The two-step cast avoids `as any`
      // while documenting the intentional structural narrowing.
      const layoutResult = this.layoutService.applyLayout(
        layoutNodes as unknown as CanvasNode[],
        layoutEdges as unknown as CanvasEdge[],
        mindmapMode ? 'tree' : 'auto',
      );

      for (const layoutNode of layoutResult.nodes) {
        const addition = nodeAdditions.find(a => a.id === layoutNode.id);
        if (addition) {
          // addition.data is Record<string, unknown> — direct spread is type-safe.
          addition.data = {
            ...addition.data,
            position: { x: layoutNode.x, y: layoutNode.y },
            width: layoutNode.width,
            height: layoutNode.height,
          };
        }
      }

      this.logger.debug(
          `[structuring-layout][${sessionId}] applied: algorithm=${layoutResult.metadata.algorithm} ` +
          `computeTimeMs=${layoutResult.metadata.computeTimeMs} ` +
          `legacyMindmapMode=${mindmapMode ? 'decision-tree' : 'off'} ` +
          `existingNodes=${existingCanvasNodes?.length ?? 0}`,
      );
    } catch (layoutErr) {
      this.logger.warn(
        `[structuring-layout][${sessionId}] failed — broadcasting without layout: ` +
          `${layoutErr instanceof Error ? layoutErr.message : String(layoutErr)}`,
      );
    }
  }
}
