import { describe, it, expect } from 'vitest';
import {
  evaluateFixture,
  generateReport,
  formatMarkdownTable,
} from '../run-deterministic-eval';

const defaultThresholds = {
  mermaidParseSuccessRate: 1.0,
  nodeCountTolerance: 0.2,
  edgeCountTolerance: 0.2,
  nodeJaccardMin: 0.6,
  edgeJaccardMin: 0.5,
  isolatedNodeMaxRatio: 0.1,
  edgeCountMin: 5,
  edgeCountMax: 150,
  p95LatencyBaselineMultiplier: 1.3,
};

const baseMeta = {
  id: 'test-fixture',
  baseline: 'test.graphir.json',
  nodeCount: 6,
  edgeCount: 3,
};

describe('evaluateFixture', () => {
  it('passes when generated matches baseline exactly', () => {
    const baseline = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }, { id: 'E' }, { id: 'F' }],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'C' },
        { source: 'C', target: 'D' },
        { source: 'D', target: 'E' },
        { source: 'E', target: 'F' },
      ],
    };
    const meta = { ...baseMeta, nodeCount: 6, edgeCount: 5 };
    const result = evaluateFixture(baseline, baseline, meta, defaultThresholds, 42, 10);
    expect(result.pass).toBe(true);
    expect(result.violations).toHaveLength(0);
    expect(result.metrics.nodeJaccard).toBe(1);
    expect(result.metrics.edgeJaccard).toBe(1);
  });

  it('fails when node count is out of tolerance', () => {
    const generated = {
      nodes: [{ id: 'A' }],
      edges: [{ source: 'A', target: 'A' }, { source: 'A', target: 'A' }, { source: 'A', target: 'A' }, { source: 'A', target: 'A' }, { source: 'A', target: 'A' }],
    };
    const baseline = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }, { id: 'E' }, { id: 'F' }],
      edges: [{ source: 'A', target: 'B' }, { source: 'B', target: 'C' }, { source: 'C', target: 'D' }, { source: 'D', target: 'E' }, { source: 'E', target: 'F' }],
    };
    const result = evaluateFixture(generated, baseline, baseMeta, defaultThresholds, 42, 10);
    expect(result.pass).toBe(false);
    expect(result.violations.some(v => v.includes('node_count_out_of_range'))).toBe(true);
  });

  it('fails when node jaccard is below threshold', () => {
    const generated = {
      nodes: [{ id: 'X' }, { id: 'Y' }, { id: 'Z' }, { id: 'W' }, { id: 'V' }, { id: 'U' }],
      edges: [
        { source: 'X', target: 'Y' },
        { source: 'Y', target: 'Z' },
        { source: 'Z', target: 'W' },
        { source: 'W', target: 'V' },
        { source: 'V', target: 'U' },
      ],
    };
    const baseline = {
      nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }, { id: 'E' }, { id: 'F' }],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'C' },
        { source: 'C', target: 'D' },
        { source: 'D', target: 'E' },
        { source: 'E', target: 'F' },
      ],
    };
    const result = evaluateFixture(generated, baseline, baseMeta, defaultThresholds, 42, 10);
    expect(result.pass).toBe(false);
    expect(result.violations.some(v => v.includes('node_jaccard_low'))).toBe(true);
    expect(result.violations.some(v => v.includes('edge_jaccard_low'))).toBe(true);
  });

  it('fails when isolated node ratio is too high', () => {
    const generated = {
      nodes: [
        { id: 'A' }, { id: 'B' }, { id: 'C' },
        { id: 'D' }, { id: 'E' }, { id: 'F' },
        { id: 'G' }, { id: 'H' },
      ],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'C' },
        { source: 'C', target: 'D' },
        { source: 'D', target: 'E' },
        { source: 'E', target: 'F' },
      ],
    };
    // G and H are isolated → 2/8 = 25% > 10%
    const baseline = generated;
    const result = evaluateFixture(generated, baseline, { ...baseMeta, nodeCount: 8, edgeCount: 5 }, defaultThresholds, 42, 10);
    expect(result.pass).toBe(false);
    expect(result.violations.some(v => v.includes('isolated_nodes_high'))).toBe(true);
  });

  it('fails when edge count violates absolute range', () => {
    const generated = {
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [
        { source: 'A', target: 'B' },
        { source: 'B', target: 'A' },
        { source: 'A', target: 'B' },
      ],
    };
    const baseline = generated;
    const result = evaluateFixture(
      generated, baseline,
      { ...baseMeta, nodeCount: 2, edgeCount: 3 },
      defaultThresholds, 42, 10,
    );
    expect(result.pass).toBe(false);
    expect(result.violations.some(v => v.includes('edge_range_violation'))).toBe(true);
  });

  it('fails for empty generated graph', () => {
    const empty = { nodes: [], edges: [] };
    const baseline = {
      nodes: [{ id: 'A' }],
      edges: [{ source: 'A', target: 'A' }],
    };
    const result = evaluateFixture(empty, baseline, baseMeta, defaultThresholds, 42, 10);
    expect(result.pass).toBe(false);
    expect(result.violations.some(v => v.includes('mermaid_parse_failed'))).toBe(true);
  });
});

describe('generateReport', () => {
  it('aggregates pass/fail correctly', () => {
    const results = [
      { fixture: 'a', seed: 1, pass: true, metrics: {} as any, violations: [] },
      { fixture: 'a', seed: 2, pass: false, metrics: {} as any, violations: ['x'] },
      { fixture: 'b', seed: 1, pass: true, metrics: {} as any, violations: [] },
    ];
    const report = generateReport(results);
    expect(report.totalRuns).toBe(3);
    expect(report.passed).toBe(2);
    expect(report.failed).toBe(1);
    expect(report.overallPass).toBe(false);
    expect(report.summary.a).toEqual({ pass: 1, fail: 1 });
    expect(report.summary.b).toEqual({ pass: 1, fail: 0 });
  });

  it('overallPass is true when all pass', () => {
    const results = [
      { fixture: 'a', seed: 1, pass: true, metrics: {} as any, violations: [] },
    ];
    expect(generateReport(results).overallPass).toBe(true);
  });
});

describe('formatMarkdownTable', () => {
  it('produces valid markdown with header and rows', () => {
    const report = generateReport([
      {
        fixture: 'test',
        seed: 42,
        pass: true,
        metrics: {
          mermaidParsed: true,
          nodeCount: 6,
          edgeCount: 5,
          nodeJaccard: 1.0,
          edgeJaccard: 1.0,
          isolatedNodeRatio: 0,
          edgeRangeValid: true,
          latencyMs: 5,
        },
        violations: [],
      },
    ]);
    const md = formatMarkdownTable(report);
    expect(md).toContain('## Deterministic Eval Report');
    expect(md).toContain('✅ PASS');
    expect(md).toContain('| test |');
  });

  it('includes violations section on failure', () => {
    const report = generateReport([
      {
        fixture: 'fail-test',
        seed: 1,
        pass: false,
        metrics: {
          mermaidParsed: true,
          nodeCount: 1,
          edgeCount: 1,
          nodeJaccard: 0.1,
          edgeJaccard: 0.1,
          isolatedNodeRatio: 0,
          edgeRangeValid: false,
          latencyMs: 5,
        },
        violations: ['node_jaccard_low: 0.100 < 0.6'],
      },
    ]);
    const md = formatMarkdownTable(report);
    expect(md).toContain('❌ FAIL');
    expect(md).toContain('### Violations');
    expect(md).toContain('node_jaccard_low');
  });
});
