/**
 * vector-math — shared vector similarity functions (#1119)
 *
 * Extracted from hybrid-fusion.stage.ts, vector-rerank.stage.ts,
 * and context-retrieval-pipeline.service.ts to eliminate 3-way duplication.
 */

/** Compute cosine similarity between two equal-length vectors. */
export function cosineSim(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0,
    normA = 0,
    normB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
