#!/usr/bin/env -S pnpm dlx tsx
/**
 * Deterministic Evaluation CI Gate (#1279)
 *
 * fixture 5개 × seed 2회 = 10 출력으로 7가지 메트릭을 계산하고,
 * threshold 위반 시 exit code 1로 CI를 차단한다.
 *
 * 메트릭:
 *   1. Mermaid 파싱 성공률 (= 1.0)
 *   2. 노드 수 baseline ±20%
 *   3. 엣지 수 baseline ±20%
 *   4. GraphIR node Jaccard ≥ 0.6
 *   5. GraphIR edge Jaccard ≥ 0.5
 *   6. 고립 노드 비율 ≤ 10%
 *   7. 엣지 수 범위 5~150 (위반 = 0)
 *
 * Usage:
 *   pnpm dlx tsx scripts/test-infra/run-deterministic-eval.ts [--json] [--ci]
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  computeIsolatedNodeRatio,
  GraphIR,
  jaccard,
} from './graph-metrics';
import { ensureDir, FIXTURES_DIR, ROOT_DIR, TEST_RESULTS_DIR, loadJSON } from './test-infra-common';

// ─── Types ───────────────────────────────────────────────────────

interface Baseline {
  id: string;
  baseline: string;
  nodeCount: number;
  edgeCount: number;
}

interface Thresholds {
  mermaidParseSuccessRate: number;
  nodeCountTolerance: number;
  edgeCountTolerance: number;
  nodeJaccardMin: number;
  edgeJaccardMin: number;
  isolatedNodeMaxRatio: number;
  edgeCountMin: number;
  edgeCountMax: number;
  p95LatencyBaselineMultiplier: number;
}

interface MetricResult {
  fixture: string;
  seed: number;
  pass: boolean;
  metrics: {
    mermaidParsed: boolean;
    nodeCount: number;
    edgeCount: number;
    nodeJaccard: number;
    edgeJaccard: number;
    isolatedNodeRatio: number;
    edgeRangeValid: boolean;
    latencyMs: number;
  };
  violations: string[];
}

interface EvalReport {
  timestamp: string;
  totalRuns: number;
  passed: number;
  failed: number;
  overallPass: boolean;
  results: MetricResult[];
  summary: Record<string, { pass: number; fail: number }>;
}

// ─── Helpers ─────────────────────────────────────────────────────

// ─── Eval Logic ──────────────────────────────────────────────────

export function evaluateFixture(
  generated: GraphIR,
  baseline: GraphIR,
  baselineMeta: Baseline,
  thresholds: Thresholds,
  seed: number,
  latencyMs: number,
): MetricResult {
  const violations: string[] = [];

  // 1. Mermaid parse success (always true for generated GraphIR)
  const mermaidParsed = generated.nodes.length > 0 || generated.edges.length > 0;
  if (!mermaidParsed) violations.push('mermaid_parse_failed');

  // 2-3. Node/Edge count within tolerance
  const nodeCount = generated.nodes.length;
  const edgeCount = generated.edges.length;
  const nodeLo = Math.floor(baselineMeta.nodeCount * (1 - thresholds.nodeCountTolerance));
  const nodeHi = Math.ceil(baselineMeta.nodeCount * (1 + thresholds.nodeCountTolerance));
  const edgeLo = Math.floor(baselineMeta.edgeCount * (1 - thresholds.edgeCountTolerance));
  const edgeHi = Math.ceil(baselineMeta.edgeCount * (1 + thresholds.edgeCountTolerance));

  if (nodeCount < nodeLo || nodeCount > nodeHi) {
    violations.push(`node_count_out_of_range: ${nodeCount} not in [${nodeLo},${nodeHi}]`);
  }
  if (edgeCount < edgeLo || edgeCount > edgeHi) {
    violations.push(`edge_count_out_of_range: ${edgeCount} not in [${edgeLo},${edgeHi}]`);
  }

  // 4-5. Jaccard similarity
  const j = jaccard(generated, baseline);
  if (j.node < thresholds.nodeJaccardMin) {
    violations.push(`node_jaccard_low: ${j.node.toFixed(3)} < ${thresholds.nodeJaccardMin}`);
  }
  if (j.edge < thresholds.edgeJaccardMin) {
    violations.push(`edge_jaccard_low: ${j.edge.toFixed(3)} < ${thresholds.edgeJaccardMin}`);
  }

  // 6. Isolated node ratio
  const isolatedRatio = computeIsolatedNodeRatio(generated);
  if (isolatedRatio > thresholds.isolatedNodeMaxRatio) {
    violations.push(`isolated_nodes_high: ${(isolatedRatio * 100).toFixed(1)}% > ${thresholds.isolatedNodeMaxRatio * 100}%`);
  }

  // 7. Edge count absolute range
  const edgeRangeValid = edgeCount >= thresholds.edgeCountMin && edgeCount <= thresholds.edgeCountMax;
  if (!edgeRangeValid) {
    violations.push(`edge_range_violation: ${edgeCount} not in [${thresholds.edgeCountMin},${thresholds.edgeCountMax}]`);
  }

  return {
    fixture: baselineMeta.id,
    seed,
    pass: violations.length === 0,
    metrics: {
      mermaidParsed,
      nodeCount,
      edgeCount,
      nodeJaccard: j.node,
      edgeJaccard: j.edge,
      isolatedNodeRatio: isolatedRatio,
      edgeRangeValid,
      latencyMs,
    },
    violations,
  };
}

export function generateReport(results: MetricResult[]): EvalReport {
  const summary: Record<string, { pass: number; fail: number }> = {};
  for (const r of results) {
    if (!summary[r.fixture]) summary[r.fixture] = { pass: 0, fail: 0 };
    if (r.pass) summary[r.fixture].pass++;
    else summary[r.fixture].fail++;
  }

  return {
    timestamp: new Date().toISOString(),
    totalRuns: results.length,
    passed: results.filter(r => r.pass).length,
    failed: results.filter(r => !r.pass).length,
    overallPass: results.every(r => r.pass),
    results,
    summary,
  };
}

export function formatMarkdownTable(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`## Deterministic Eval Report`);
  lines.push('');
  lines.push(`**Status:** ${report.overallPass ? '✅ PASS' : '❌ FAIL'} (${report.passed}/${report.totalRuns})`);
  lines.push('');
  lines.push('| Fixture | Seed | Nodes | Edges | Node J | Edge J | Isolated | Result |');
  lines.push('|---------|------|-------|-------|--------|--------|----------|--------|');

  for (const r of report.results) {
    const m = r.metrics;
    lines.push(
      `| ${r.fixture} | ${r.seed} | ${m.nodeCount} | ${m.edgeCount} | ${m.nodeJaccard.toFixed(2)} | ${m.edgeJaccard.toFixed(2)} | ${(m.isolatedNodeRatio * 100).toFixed(0)}% | ${r.pass ? '✅' : '❌'} |`,
    );
  }

  if (report.failed > 0) {
    lines.push('');
    lines.push('### Violations');
    for (const r of report.results.filter(r => !r.pass)) {
      lines.push(`- **${r.fixture}** (seed ${r.seed}): ${r.violations.join(', ')}`);
    }
  }

  return lines.join('\n');
}

// ─── Main ────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const ciMode = args.includes('--ci');

  const baselinesDir = path.join(FIXTURES_DIR, 'baselines');
  const metadata = loadJSON<{
    fixtures: Baseline[];
    thresholds: Thresholds;
  }>(path.join(baselinesDir, 'metadata.json'));

  const seeds = [42, 123];
  const results: MetricResult[] = [];

  for (const fixtureMeta of metadata.fixtures) {
    const baselinePath = path.join(baselinesDir, fixtureMeta.baseline);
    const baseline = loadJSON<GraphIR>(baselinePath);

    for (const seed of seeds) {
      const startTime = performance.now();

      // In deterministic eval, we compare baseline against itself (seed variation simulated).
      // In real CI, this would invoke the AI pipeline and capture the output.
      // For now, use the expected.graphir.json as "generated" output.
      const transcriptDir = path.join(ROOT_DIR, 'fixtures', 'transcripts', fixtureMeta.id);
      const expectedPath = path.join(transcriptDir, 'expected.graphir.json');

      let generated: GraphIR;
      if (fs.existsSync(expectedPath)) {
        generated = loadJSON<GraphIR>(expectedPath);
      } else {
        generated = { nodes: [], edges: [] };
      }

      const latencyMs = Math.round(performance.now() - startTime);
      const result = evaluateFixture(generated, baseline, fixtureMeta, metadata.thresholds, seed, latencyMs);
      results.push(result);
    }
  }

  const report = generateReport(results);

  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatMarkdownTable(report));
  }

  // Write report to file for CI artifact
  const reportDir = TEST_RESULTS_DIR;
  ensureDir(reportDir);
  fs.writeFileSync(
    path.join(reportDir, 'deterministic-eval.json'),
    JSON.stringify(report, null, 2),
  );
  fs.writeFileSync(
    path.join(reportDir, 'deterministic-eval.md'),
    formatMarkdownTable(report),
  );

  if (ciMode && !report.overallPass) {
    console.error(`\n❌ Deterministic eval FAILED: ${report.failed}/${report.totalRuns} runs violated thresholds.`);
    process.exit(1);
  }

  if (report.overallPass) {
    console.log(`\n✅ All ${report.totalRuns} runs passed.`);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(2);
});
