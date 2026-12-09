/**
 * StructuringContextService (Phase 1-A)
 *
 * Redis-backed storage for per-session structuring context.
 * Tracks the progressive state needed for multi-run structuring:
 *   - runIndex: how many structuring runs have occurred
 *   - compressedTree: indented text summary of the current canvas
 *   - reasoningHistory: last N reasoning summaries from previous runs
 *   - previousStrategy: last detected diagram strategy
 *   - totalNodeCount / totalEdgeCount: canvas size hints
 *
 * Redis key: meeting:context:{sessionId}  (JSON, TTL 2h)
 *
 * buildCompressedTree() converts raw node/edge arrays into a compact
 * indented string (~100 tokens for 20 nodes vs ~600 tokens for raw JSON).
 */

import { Injectable, Logger } from '@nestjs/common';
import { RedisConfigService } from '../../../common/config/redis.config';
import { StructuringContext, DiagramStrategy } from './structuring-strategy.interface';
import {
  contextKey,
  reasoningHistoryKey,
  previousStrategyKey,
  KEY_TTL_SECONDS,
} from './redis-keys';

/** Maximum reasoning history entries to keep (sliding window). */
const MAX_REASONING_HISTORY = 5;

/** Maximum nodes to include in the compressed tree output. */
const MAX_TREE_NODES = 40;

@Injectable()
export class StructuringContextService {
  private readonly logger = new Logger(StructuringContextService.name);

  constructor(private readonly redisConfigService: RedisConfigService) {}

  // ============================================================================
  // Context storage
  // ============================================================================

  /**
   * Load the stored context for a session.
   * Returns null if no context exists (first run).
   */
  async getContext(sessionId: string): Promise<StructuringContext | null> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(contextKey(sessionId));
    if (!raw) return null;

    try {
      return JSON.parse(raw) as StructuringContext;
    } catch {
      this.logger.warn(`[${sessionId}] Failed to parse stored context — resetting`);
      return null;
    }
  }

  /**
   * Merge partial updates into the stored context and persist.
   * Creates a fresh context if none exists.
   */
  async updateContext(
    sessionId: string,
    partial: Partial<Omit<StructuringContext, 'sessionId'>>,
  ): Promise<void> {
    const redis = this.redisConfigService.getClient();
    const existing = await this.getContext(sessionId);

    const defaults: StructuringContext = {
      sessionId,
      runIndex: 0,
      compressedTree: '',
      reasoningHistory: [],
      previousStrategy: null,
      totalNodeCount: 0,
      totalEdgeCount: 0,
    };

    const next: StructuringContext = { ...(existing ?? defaults), ...partial, sessionId };

    // Enforce sliding window on reasoning history
    if (next.reasoningHistory.length > MAX_REASONING_HISTORY) {
      next.reasoningHistory = next.reasoningHistory.slice(-MAX_REASONING_HISTORY);
    }

    await redis.set(contextKey(sessionId), JSON.stringify(next), 'EX', KEY_TTL_SECONDS);
  }

  /**
   * Delete the stored context (call after session ends or on clearSession).
   */
  async clearContext(sessionId: string): Promise<void> {
    const redis = this.redisConfigService.getClient();
    await redis.del(contextKey(sessionId));
    this.logger.debug(`[${sessionId}] context cleared`);
  }

  // ============================================================================
  // Reasoning history & strategy persistence (Phase 2-B)
  // ============================================================================

  /**
   * Load reasoning history from Redis.
   * Returns empty array if no history exists.
   */
  async getReasoningHistory(sessionId: string): Promise<string[]> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(reasoningHistoryKey(sessionId));
    if (!raw) return [];
    try {
      return JSON.parse(raw) as string[];
    } catch {
      return [];
    }
  }

  /**
   * Load previously detected diagram strategy from Redis.
   */
  async getPreviousStrategy(sessionId: string): Promise<DiagramStrategy | null> {
    const redis = this.redisConfigService.getClient();
    const raw = await redis.get(previousStrategyKey(sessionId));
    if (raw === 'mindmap' || raw === 'flowchart' || raw === 'hybrid') {
      return raw;
    }
    return null;
  }

  /**
   * Save reasoning summary and detected strategy to Redis.
   * Maintains a sliding window of MAX_REASONING_HISTORY entries.
   */
  async saveReasoningAndStrategy(
    sessionId: string,
    reasoning: string | undefined,
    detectedStrategy: string,
  ): Promise<void> {
    const redis = this.redisConfigService.getClient();

    // Save detected strategy
    await redis.set(previousStrategyKey(sessionId), detectedStrategy, 'EX', KEY_TTL_SECONDS);

    // Append reasoning to history (max entries enforced)
    if (reasoning) {
      const history = await this.getReasoningHistory(sessionId);
      history.push(reasoning);
      const trimmed =
        history.length > MAX_REASONING_HISTORY ? history.slice(-MAX_REASONING_HISTORY) : history;
      await redis.set(
        reasoningHistoryKey(sessionId),
        JSON.stringify(trimmed),
        'EX',
        KEY_TTL_SECONDS,
      );
    }
  }

  // ============================================================================
  // Compressed tree builder (Phase 2-A)
  // ============================================================================

  /**
   * Convert canvas nodes + edges into a compact indented tree string.
   *
   * Example output:
   *   스프린트 계획 (root, 3 children)
   *   ├── 백엔드 (branch, 2 children)
   *   │   ├── API (leaf)
   *   │   └── DB (leaf)
   *   └── QA (branch, 0 children)
   *   Edges: 6
   *
   * Falls back to a flat bullet list when no edges are present.
   * Returns empty string when nodes array is empty.
   */
  buildCompressedTree(nodes: unknown[], edges: unknown[]): string {
    if (!Array.isArray(nodes) || nodes.length === 0) return '';

    // ── 1. Normalise nodes ──────────────────────────────────────────────────
    const nodeMap = new Map<string, string>(); // id → label
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      const node = n as Record<string, unknown>;
      const id = String(node['id'] ?? '');
      if (!id) continue;
      const data = (node['data'] as Record<string, unknown>) ?? {};
      const label = String(data['label'] ?? node['label'] ?? id);
      nodeMap.set(id, label.slice(0, 40)); // cap label length
    }

    const edgeArray = Array.isArray(edges) ? edges : [];
    const edgeCount = edgeArray.length;

    // ── 2. Build adjacency (parent → children) ─────────────────────────────
    const children = new Map<string, string[]>(); // parentId → childId[]
    const hasParent = new Set<string>();

    for (const e of edgeArray) {
      if (!e || typeof e !== 'object') continue;
      const edge = e as Record<string, unknown>;
      const data = (edge['data'] as Record<string, unknown>) ?? {};
      const source = String(edge['source'] ?? data['source'] ?? '');
      const target = String(edge['target'] ?? data['target'] ?? '');
      if (!source || !target || !nodeMap.has(source) || !nodeMap.has(target)) continue;

      if (!children.has(source)) children.set(source, []);
      children.get(source)!.push(target);
      hasParent.add(target);
    }

    // ── 3. Flat fallback when no edges ─────────────────────────────────────
    if (children.size === 0) {
      const lines = [...nodeMap.entries()]
        .slice(0, MAX_TREE_NODES)
        .map(([, label]) => `• ${label}`);
      return [...lines, `Edges: ${edgeCount}`].join('\n');
    }

    // ── 4. Find roots (no incoming edges) ──────────────────────────────────
    const roots = [...nodeMap.keys()].filter(id => !hasParent.has(id));
    const startNodes = roots.length > 0 ? roots : [[...nodeMap.keys()][0]];

    // ── 5. DFS traversal ───────────────────────────────────────────────────
    const lines: string[] = [];
    const visited = new Set<string>();

    const dfs = (nodeId: string, prefix: string, isLast: boolean, isRoot: boolean): void => {
      if (visited.has(nodeId) || lines.length >= MAX_TREE_NODES) return;
      visited.add(nodeId);

      const label = nodeMap.get(nodeId) ?? nodeId;
      const childIds = children.get(nodeId) ?? [];
      const childCount = childIds.length;

      let roleHint: string;
      if (isRoot) {
        roleHint = `root${childCount > 0 ? `, ${childCount} children` : ''}`;
      } else {
        roleHint = childCount > 0 ? `branch, ${childCount} children` : 'leaf';
      }

      const connector = isRoot ? '' : isLast ? '└── ' : '├── ';
      lines.push(`${prefix}${connector}${label} (${roleHint})`);

      const childPrefix = isRoot ? '' : prefix + (isLast ? '    ' : '│   ');
      childIds.forEach((childId, idx) => {
        dfs(childId, childPrefix, idx === childIds.length - 1, false);
      });
    };

    startNodes.forEach(rootId => {
      if (rootId) dfs(rootId, '', true, true);
    });

    // ── 6. Append unreached nodes (disconnected subgraphs) ─────────────────
    const unreached = [...nodeMap.keys()].filter(id => !visited.has(id));
    if (unreached.length > 0 && lines.length < MAX_TREE_NODES) {
      lines.push('(disconnected)');
      unreached.slice(0, 5).forEach(id => lines.push(`• ${nodeMap.get(id) ?? id}`));
    }

    lines.push(`Edges: ${edgeCount}`);
    return lines.join('\n');
  }
}
