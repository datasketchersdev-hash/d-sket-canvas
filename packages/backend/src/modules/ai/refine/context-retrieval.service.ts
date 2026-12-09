/**
 * ContextRetrievalService — Lexical context retrieval for canvas refine (#1178)
 *
 * Selects a relevant subset of canvas nodes for a refine instruction without
 * embedding or vector search. Strategy:
 *
 *   1. Tokenize the instruction → strip Korean/English stop-words + action verbs
 *   2. Substring-match tokens against each node's text fields (text, label, file, url)
 *   3. Expand matched set by 1 hop via edges (both directions)
 *   4. Optionally trim result to a token budget (≈ 4 chars per token)
 *
 * Called by #1177 refine pipeline before prompt construction.
 * No external I/O — pure in-process logic, safe to use synchronously.
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';

// ─── Public types ─────────────────────────────────────────────────────────────

export interface ContextRetrievalOptions {
  /**
   * Approximate token budget for the returned node set.
   * Nodes are counted by summing their serialized text length ÷ 4.
   * Defaults to 2000 tokens (≈ 8 000 chars), which fits comfortably in a
   * 128 k-context model alongside the instruction and system prompt.
   */
  tokenBudget?: number;
}

export interface ContextRetrievalResult {
  /** Final node set: directly matched + 1-hop neighbours */
  nodes: CanvasNode[];
  /** IDs of nodes matched by keyword */
  matchedNodeIds: Set<string>;
  /** IDs of nodes added via 1-hop expansion */
  hopNodeIds: Set<string>;
  /** Effective keywords used for matching (after stop-word removal) */
  keywords: string[];
  /** True when the token budget caused nodes to be dropped */
  truncated: boolean;
}

// ─── Stop-word lists ──────────────────────────────────────────────────────────

/**
 * Korean particles, copulas, and common function words.
 * These carry no semantic content useful for node matching.
 */
const KO_STOP_WORDS = new Set([
  // particles
  '이',
  '가',
  '을',
  '를',
  '은',
  '는',
  '에',
  '의',
  '와',
  '과',
  '도',
  '으로',
  '로',
  '에서',
  '부터',
  '까지',
  '만',
  '이나',
  '이고',
  '하고',
  // conjunctions
  '그리고',
  '또는',
  '혹은',
  '하지만',
  '그러나',
  '그래서',
  '따라서',
  '즉',
  // demonstratives / question words
  '이렇게',
  '저렇게',
  '어떻게',
  '무엇',
  '어디',
  '언제',
  '누가',
  '왜',
  '어떤',
  '이런',
  '저런',
  '그런',
  '이것',
  '저것',
  '그것',
  '이',
  '그',
  '저',
  // common action/instruction words that don't identify nodes
  '해주세요',
  '해주세요',
  '바꿔',
  '바꿔주세요',
  '수정',
  '수정해',
  '수정해주세요',
  '변경',
  '변경해',
  '변경해주세요',
  '추가',
  '추가해',
  '추가해주세요',
  '삭제',
  '삭제해',
  '삭제해주세요',
  '만들어',
  '만들어주세요',
  '보여',
  '해줘',
  '주세요',
  '해',
  '좀',
  // verb endings frequently appearing standalone
  '입니다',
  '합니다',
  '있습니다',
  '있어',
  '되어',
  '되면',
  '하면',
  '이면',
  '했습니다',
  '됩니다',
  '합니다',
  '해야',
  '해야합니다',
]);

/**
 * English stop-words — articles, prepositions, auxiliaries, conjunctions.
 */
const EN_STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'could',
  'should',
  'may',
  'might',
  'must',
  'can',
  'shall',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'by',
  'from',
  'up',
  'about',
  'into',
  'through',
  'and',
  'but',
  'or',
  'not',
  'no',
  'this',
  'that',
  'it',
  'they',
  'all',
  'also',
  'as',
  'if',
  'so',
  'then',
  'than',
  'just',
  'make',
  'change',
  'update',
  'add',
  'remove',
  'delete',
  'edit',
  'modify',
  'please',
  'need',
  'want',
  'use',
  'i',
  'me',
  'my',
  'we',
  'our',
  'you',
  'your',
]);

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class ContextRetrievalService {
  /** Default token budget (≈ 2 000 tokens → 8 000 chars) */
  static readonly DEFAULT_TOKEN_BUDGET = 2_000;

  /** Minimum keyword length to avoid noise from single characters */
  private static readonly MIN_KEYWORD_LEN = 2;

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Select canvas nodes relevant to `instruction` using lexical matching.
   *
   * @param instruction  User's refine instruction text
   * @param allNodes     All nodes currently on the canvas
   * @param allEdges     All edges currently on the canvas
   * @param options      Optional configuration (tokenBudget)
   * @returns            Matched + 1-hop nodes, keyword list, and metadata
   */
  selectRelevantNodes(
    instruction: string,
    allNodes: CanvasNode[],
    allEdges: CanvasEdge[],
    options: ContextRetrievalOptions = {},
  ): ContextRetrievalResult {
    const tokenBudget = options.tokenBudget ?? ContextRetrievalService.DEFAULT_TOKEN_BUDGET;

    // 1. Tokenize instruction → keywords
    const keywords = this.tokenize(instruction);

    // Fast path: no meaningful keywords → return empty set
    if (keywords.length === 0) {
      return {
        nodes: [],
        matchedNodeIds: new Set(),
        hopNodeIds: new Set(),
        keywords: [],
        truncated: false,
      };
    }

    // 2. Direct match: nodes whose text fields contain any keyword
    const matchedNodeIds = new Set<string>();
    for (const node of allNodes) {
      if (this.nodeMatchesAnyKeyword(node, keywords)) {
        matchedNodeIds.add(node.id);
      }
    }

    // 3. 1-hop expansion via edges
    const hopNodeIds = new Set<string>();
    const adjacency = this.buildAdjacency(allEdges);

    for (const id of matchedNodeIds) {
      const neighbours = adjacency.get(id) ?? [];
      for (const neighbourId of neighbours) {
        if (!matchedNodeIds.has(neighbourId)) {
          hopNodeIds.add(neighbourId);
        }
      }
    }

    // 4. Merge, preserving stable order (matched first, then hop)
    const nodeById = new Map(allNodes.map(n => [n.id, n]));
    const candidateIds = [...matchedNodeIds, ...hopNodeIds];
    const candidates = candidateIds
      .map(id => nodeById.get(id))
      .filter((n): n is CanvasNode => n !== undefined);

    // 5. Trim to token budget (matched nodes always kept; hops trimmed first)
    const { nodes, truncated } = this.trimToTokenBudget(candidates, matchedNodeIds, tokenBudget);

    return { nodes, matchedNodeIds, hopNodeIds, keywords, truncated };
  }

  // ── Tokenization ───────────────────────────────────────────────────────────

  /**
   * Tokenize `text` into lowercase keywords:
   *  - Split on whitespace and punctuation (including Korean punctuation)
   *  - Remove tokens shorter than MIN_KEYWORD_LEN
   *  - Remove Korean and English stop-words
   */
  tokenize(text: string): string[] {
    if (!text || text.trim().length === 0) return [];

    // Split on whitespace, CJK punctuation, and common ASCII punctuation
    const tokens = text
      .toLowerCase()
      .split(/[\s\-\u3000\uff0c\u3001\uff0e\uff01\uff1f\u2026.,!?;:()\[\]{}"'\/\\|@#$%^&*+=<>~`]+/)
      .filter(t => t.length >= ContextRetrievalService.MIN_KEYWORD_LEN);

    // Remove stop-words
    return tokens.filter(t => !KO_STOP_WORDS.has(t) && !EN_STOP_WORDS.has(t));
  }

  // ── Matching ───────────────────────────────────────────────────────────────

  /**
   * Returns true if any of the node's text fields contain `keyword`
   * as a case-insensitive substring.
   */
  private nodeMatchesKeyword(node: CanvasNode, keyword: string): boolean {
    const fields = this.extractTextFields(node);
    return fields.some(f => f.includes(keyword));
  }

  /** Returns true if any keyword matches the node */
  private nodeMatchesAnyKeyword(node: CanvasNode, keywords: string[]): boolean {
    const fields = this.extractTextFields(node);
    if (fields.length === 0) return false;
    return keywords.some(kw => fields.some(f => f.includes(kw)));
  }

  /**
   * Extract all searchable text fields from a node (lower-cased).
   * Covers all node types: text, file, link, group, sticky, markdown, etc.
   */
  extractTextFields(node: CanvasNode): string[] {
    const raw: (string | undefined)[] = [node.text, node.label, node.file, node.url, node.id];
    return raw
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .map(v => v.toLowerCase());
  }

  // ── Graph helpers ──────────────────────────────────────────────────────────

  /**
   * Build an undirected adjacency map from edges.
   * Both `fromNode → toNode` and `toNode → fromNode` are recorded.
   */
  buildAdjacency(edges: CanvasEdge[]): Map<string, string[]> {
    const adj = new Map<string, string[]>();

    const add = (from: string, to: string): void => {
      const list = adj.get(from);
      if (list) list.push(to);
      else adj.set(from, [to]);
    };

    for (const edge of edges) {
      add(edge.fromNode, edge.toNode);
      add(edge.toNode, edge.fromNode);
    }

    return adj;
  }

  // ── Token budget ───────────────────────────────────────────────────────────

  /**
   * Approximate token count for a node: sum of field lengths ÷ 4.
   * This is intentionally coarse — we don't need precision here.
   */
  private estimateNodeTokens(node: CanvasNode): number {
    const charCount = this.extractTextFields(node).reduce((sum, f) => sum + f.length, 0);
    return Math.ceil(charCount / 4) + 1; // +1 base cost per node
  }

  /**
   * Trim candidate list to stay within `tokenBudget`.
   * Matched nodes are kept first; hop nodes are dropped from the end
   * if budget is exceeded.
   */
  private trimToTokenBudget(
    candidates: CanvasNode[],
    matchedNodeIds: Set<string>,
    tokenBudget: number,
  ): { nodes: CanvasNode[]; truncated: boolean } {
    let used = 0;
    const nodes: CanvasNode[] = [];

    // Two passes: matched first, then hop nodes
    const matched = candidates.filter(n => matchedNodeIds.has(n.id));
    const hops = candidates.filter(n => !matchedNodeIds.has(n.id));

    for (const node of matched) {
      used += this.estimateNodeTokens(node);
      nodes.push(node);
    }

    let truncated = false;
    for (const node of hops) {
      const cost = this.estimateNodeTokens(node);
      if (used + cost > tokenBudget) {
        truncated = true;
        break;
      }
      used += cost;
      nodes.push(node);
    }

    return { nodes, truncated };
  }
}
