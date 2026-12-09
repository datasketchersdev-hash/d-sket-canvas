/**
 * BM25IndexService (#1104)
 *
 * In-memory BM25 retrieval over canvas nodes.
 * No Redis needed — the full canvas state is provided at each call,
 * so the index is always current and never stale.
 *
 * Tokenizer: Intl.Segmenter (CJK granularity=word) with Latin fallback.
 * Supports: ko, ja, zh, en, mixed — no external dependencies (no mecab).
 *
 * BM25 params: k1=1.5, b=0.75 (standard defaults).
 */

import { Injectable } from '@nestjs/common';
import { CanvasNode } from './context-retrieval.interface';

/** BM25 tuning parameters */
const K1 = 1.5;
const B = 0.75;

interface SegmenterSegment {
  segment: string;
  isWordLike?: boolean;
}

interface SegmenterLike {
  segment(text: string): Iterable<SegmenterSegment>;
}

interface IntlWithSegmenter {
  Segmenter?: new (locale: string, options: { granularity: 'word' }) => SegmenterLike;
}

export interface BM25Hit {
  nodeId: string;
  score: number;
}

@Injectable()
export class BM25IndexService {
  // ============================================================================
  // Tokenization
  // ============================================================================

  /**
   * Tokenize a string for BM25.
   * Uses Intl.Segmenter for CJK content when available (Node 18+),
   * falls back to non-alphanumeric split for Latin scripts.
   */
  tokenize(text: string): string[] {
    if (!text?.trim()) return [];

    // Detect if text is predominantly CJK
    const cjkRatio =
      (text.match(/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF]/g)?.length ??
        0) / text.length;

    if (cjkRatio > 0.2) {
      try {
        const Segmenter = (Intl as typeof Intl & IntlWithSegmenter).Segmenter;
        if (!Segmenter) {
          throw new Error('Intl.Segmenter unavailable');
        }
        const segmenter = new Segmenter('ko', { granularity: 'word' });
        const wordTokens: string[] = Array.from(segmenter.segment(text))
          .filter(seg => seg.isWordLike)
          .map(seg => seg.segment.toLowerCase());

        // Supplement with character bigrams for better CJK recall
        const bigrams: string[] = [];
        const chars = [...text].filter(c => /[\uAC00-\uD7AF\u4E00-\u9FFF\u3040-\u30FF]/.test(c));
        for (let i = 0; i < chars.length - 1; i++) {
          const current = chars[i];
          const next = chars[i + 1];
          if (current && next) bigrams.push(current + next);
        }
        return [...wordTokens, ...bigrams];
      } catch {
        // Segmenter unavailable — fall through to bigram-only
        const chars = [...text];
        const bigrams: string[] = [];
        for (let i = 0; i < chars.length - 1; i++) {
          const current = chars[i];
          const next = chars[i + 1];
          if (current && next) bigrams.push(current + next);
        }
        return bigrams.filter(Boolean);
      }
    }

    // Latin: split on non-alphanumeric, lowercase
    return text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(t => t.length >= 2);
  }

  // ============================================================================
  // BM25 Scoring
  // ============================================================================

  /**
   * Score all canvas nodes against a query transcript.
   * Returns hits sorted by score descending (only nodes with score > 0).
   *
   * @param nodes   Current canvas nodes
   * @param query   Transcript chunk
   * @param limit   Maximum results (default 15)
   */
  search(nodes: CanvasNode[], query: string, limit = 15): BM25Hit[] {
    if (!nodes.length || !query.trim()) return [];

    const queryTerms = this.tokenize(query);
    if (!queryTerms.length) return [];

    // Build per-node token bags (label + text)
    const nodeTokenBags = new Map<string, string[]>();
    for (const n of nodes) {
      const raw = [n.data.label ?? '', n.data.text ?? ''].join(' ');
      nodeTokenBags.set(n.id, this.tokenize(raw));
    }

    const N = nodeTokenBags.size;
    const avgLen =
      Array.from(nodeTokenBags.values()).reduce((s, t) => s + t.length, 0) / Math.max(N, 1);

    // Document frequency per term
    const df = new Map<string, number>();
    for (const tokens of nodeTokenBags.values()) {
      const unique = new Set(tokens);
      for (const t of unique) df.set(t, (df.get(t) ?? 0) + 1);
    }

    // Score each node
    const hits: BM25Hit[] = [];

    for (const [nodeId, tokens] of nodeTokenBags) {
      const len = tokens.length;
      if (len === 0) continue;

      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

      let score = 0;
      for (const q of queryTerms) {
        const termFreq = tf.get(q) ?? 0;
        if (termFreq === 0) continue;
        const docFreq = df.get(q) ?? 0;
        const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
        const tfNorm = (termFreq * (K1 + 1)) / (termFreq + K1 * (1 - B + B * (len / avgLen)));
        score += idf * tfNorm;
      }

      if (score > 0) hits.push({ nodeId, score });
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  /**
   * Score ALL canvas nodes against a query, returning a Map<nodeId, score>.
   * Unlike `search()`, this includes nodes with score=0 and applies no limit.
   * Used by HybridFusionStage so BM25 scores can be min-max normalized
   * across the full node pool before fusing with cosine similarity.
   */
  scoreAll(nodes: CanvasNode[], query: string): Map<string, number> {
    const result = new Map<string, number>();
    if (!nodes.length || !query.trim()) {
      for (const n of nodes) result.set(n.id, 0);
      return result;
    }

    const queryTerms = this.tokenize(query);
    if (!queryTerms.length) {
      for (const n of nodes) result.set(n.id, 0);
      return result;
    }

    const nodeTokenBags = new Map<string, string[]>();
    for (const n of nodes) {
      const raw = [n.data.label ?? '', n.data.text ?? ''].join(' ');
      nodeTokenBags.set(n.id, this.tokenize(raw));
    }

    const N = nodeTokenBags.size;
    const avgLen =
      Array.from(nodeTokenBags.values()).reduce((s, t) => s + t.length, 0) / Math.max(N, 1);

    const df = new Map<string, number>();
    for (const tokens of nodeTokenBags.values()) {
      const unique = new Set(tokens);
      for (const t of unique) df.set(t, (df.get(t) ?? 0) + 1);
    }

    for (const [nodeId, tokens] of nodeTokenBags) {
      const len = tokens.length;
      if (len === 0) {
        result.set(nodeId, 0);
        continue;
      }

      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);

      let score = 0;
      for (const q of queryTerms) {
        const termFreq = tf.get(q) ?? 0;
        if (termFreq === 0) continue;
        const docFreq = df.get(q) ?? 0;
        const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
        const tfNorm = (termFreq * (K1 + 1)) / (termFreq + K1 * (1 - B + B * (len / avgLen)));
        score += idf * tfNorm;
      }
      result.set(nodeId, score);
    }

    return result;
  }
}
