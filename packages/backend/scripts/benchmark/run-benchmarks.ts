/**
 * Run Benchmarks Script
 *
 * Executes all performance benchmarks and generates a report.
 * Usage: pnpm exec ts-node scripts/benchmark/run-benchmarks.ts
 */

import * as fs from 'fs';
import * as path from 'path';

interface BenchmarkResult {
  name: string;
  iterations: number;
  avgTime: number;
  minTime: number;
  maxTime: number;
  p50: number;
  p95: number;
  p99: number;
  target: number;
  passed: boolean;
}

interface BenchmarkReport {
  timestamp: string;
  nodeVersion: string;
  platform: string;
  results: BenchmarkResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
  };
}

// Performance targets (in milliseconds)
const TARGETS = {
  createNode: 10,
  updateNode: 5,
  deleteNode: 5,
  loadCanvas100: 100,
  loadCanvas500: 300,
  loadCanvas1000: 500,
  jsonParse100Nodes: 10,
  jsonParse1000Nodes: 50,
  jsonStringify100Nodes: 10,
  jsonStringify1000Nodes: 50,
};

/**
 * Run a single benchmark
 */
async function runBenchmark(
  name: string,
  fn: () => Promise<void> | void,
  iterations: number = 100,
  target: number
): Promise<BenchmarkResult> {
  const times: number[] = [];

  // Warmup
  for (let i = 0; i < 10; i++) {
    await fn();
  }

  // Actual runs
  for (let i = 0; i < iterations; i++) {
    const start = process.hrtime.bigint();
    await fn();
    const end = process.hrtime.bigint();
    times.push(Number(end - start) / 1_000_000); // Convert to ms
  }

  times.sort((a, b) => a - b);

  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const min = times[0];
  const max = times[times.length - 1];
  const p50 = times[Math.floor(times.length * 0.5)];
  const p95 = times[Math.floor(times.length * 0.95)];
  const p99 = times[Math.floor(times.length * 0.99)];

  return {
    name,
    iterations,
    avgTime: avg,
    minTime: min,
    maxTime: max,
    p50,
    p95,
    p99,
    target,
    passed: avg <= target,
  };
}

/**
 * Generate canvas test data
 */
function generateCanvasData(nodeCount: number) {
  const nodes = [];
  const edges = [];

  for (let i = 0; i < nodeCount; i++) {
    nodes.push({
      id: `node-${i}`,
      type: 'text',
      x: (i % 20) * 300,
      y: Math.floor(i / 20) * 200,
      width: 250,
      height: 120,
      text: `Node ${i} with some content to simulate real data`,
      color: String((i % 6) + 1),
    });

    if (i > 0 && i % 5 !== 0) {
      edges.push({
        id: `edge-${i}`,
        fromNode: `node-${i - 1}`,
        toNode: `node-${i}`,
        toEnd: 'arrow',
      });
    }
  }

  return { nodes, edges };
}

/**
 * Canvas operation benchmarks
 */
async function runCanvasOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  // Simulate node creation
  const createNodeBenchmark = await runBenchmark(
    'Create Node',
    () => {
      const node = {
        id: `node-${Date.now()}`,
        type: 'text',
        x: Math.random() * 1000,
        y: Math.random() * 1000,
        width: 250,
        height: 120,
        text: 'New node',
        color: '1',
      };
      // Simulate database insert (just object creation for now)
      return Promise.resolve();
    },
    1000,
    TARGETS.createNode
  );
  results.push(createNodeBenchmark);

  // Simulate node update
  const existingNode = {
    id: 'node-1',
    type: 'text',
    x: 100,
    y: 100,
    width: 250,
    height: 120,
    text: 'Existing node',
    color: '1',
  };

  const updateNodeBenchmark = await runBenchmark(
    'Update Node',
    () => {
      const updatedNode = {
        ...existingNode,
        text: `Updated at ${Date.now()}`,
        x: existingNode.x + 10,
      };
      return Promise.resolve();
    },
    1000,
    TARGETS.updateNode
  );
  results.push(updateNodeBenchmark);

  // Simulate node deletion
  const deleteNodeBenchmark = await runBenchmark(
    'Delete Node',
    () => {
      // Simulate deletion
      return Promise.resolve();
    },
    1000,
    TARGETS.deleteNode
  );
  results.push(deleteNodeBenchmark);

  return results;
}

/**
 * Canvas loading benchmarks
 */
async function runCanvasLoadingBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  // Pre-generate canvas data
  const canvas100 = generateCanvasData(100);
  const canvas500 = generateCanvasData(500);
  const canvas1000 = generateCanvasData(1000);

  // Serialize for realistic loading simulation
  const json100 = JSON.stringify(canvas100);
  const json500 = JSON.stringify(canvas500);
  const json1000 = JSON.stringify(canvas1000);

  // Load canvas with 100 nodes
  const load100Benchmark = await runBenchmark(
    'Load Canvas (100 nodes)',
    () => {
      const data = JSON.parse(json100);
      // Simulate processing
      const processed = {
        ...data,
        loadedAt: Date.now(),
      };
      return Promise.resolve();
    },
    100,
    TARGETS.loadCanvas100
  );
  results.push(load100Benchmark);

  // Load canvas with 500 nodes
  const load500Benchmark = await runBenchmark(
    'Load Canvas (500 nodes)',
    () => {
      const data = JSON.parse(json500);
      const processed = {
        ...data,
        loadedAt: Date.now(),
      };
      return Promise.resolve();
    },
    50,
    TARGETS.loadCanvas500
  );
  results.push(load500Benchmark);

  // Load canvas with 1000 nodes
  const load1000Benchmark = await runBenchmark(
    'Load Canvas (1000 nodes)',
    () => {
      const data = JSON.parse(json1000);
      const processed = {
        ...data,
        loadedAt: Date.now(),
      };
      return Promise.resolve();
    },
    20,
    TARGETS.loadCanvas1000
  );
  results.push(load1000Benchmark);

  return results;
}

/**
 * JSON serialization benchmarks
 */
async function runSerializationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  const canvas100 = generateCanvasData(100);
  const canvas1000 = generateCanvasData(1000);

  // JSON.stringify 100 nodes
  const stringify100Benchmark = await runBenchmark(
    'JSON.stringify (100 nodes)',
    () => {
      JSON.stringify(canvas100);
    },
    1000,
    TARGETS.jsonStringify100Nodes
  );
  results.push(stringify100Benchmark);

  // JSON.stringify 1000 nodes
  const stringify1000Benchmark = await runBenchmark(
    'JSON.stringify (1000 nodes)',
    () => {
      JSON.stringify(canvas1000);
    },
    100,
    TARGETS.jsonStringify1000Nodes
  );
  results.push(stringify1000Benchmark);

  const json100 = JSON.stringify(canvas100);
  const json1000 = JSON.stringify(canvas1000);

  // JSON.parse 100 nodes
  const parse100Benchmark = await runBenchmark(
    'JSON.parse (100 nodes)',
    () => {
      JSON.parse(json100);
    },
    1000,
    TARGETS.jsonParse100Nodes
  );
  results.push(parse100Benchmark);

  // JSON.parse 1000 nodes
  const parse1000Benchmark = await runBenchmark(
    'JSON.parse (1000 nodes)',
    () => {
      JSON.parse(json1000);
    },
    100,
    TARGETS.jsonParse1000Nodes
  );
  results.push(parse1000Benchmark);

  return results;
}

/**
 * Print benchmark results
 */
function printResults(results: BenchmarkResult[]): void {
  console.log('\n=== Benchmark Results ===\n');
  console.log('| Benchmark | Avg (ms) | P95 (ms) | Target | Status |');
  console.log('|-----------|----------|----------|--------|--------|');

  for (const result of results) {
    const status = result.passed ? 'PASS' : 'FAIL';
    console.log(
      `| ${result.name.padEnd(25)} | ${result.avgTime.toFixed(2).padStart(8)} | ${result.p95.toFixed(2).padStart(8)} | ${result.target.toString().padStart(6)} | ${status.padStart(6)} |`
    );
  }

  const passed = results.filter(r => r.passed).length;
  const failed = results.length - passed;

  console.log('\n=========================');
  console.log(`Total: ${results.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log('=========================\n');
}

/**
 * Save report to file
 */
function saveReport(results: BenchmarkResult[]): void {
  const report: BenchmarkReport = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    results,
    summary: {
      total: results.length,
      passed: results.filter(r => r.passed).length,
      failed: results.filter(r => !r.passed).length,
    },
  };

  const reportsDir = path.join(process.cwd(), 'reports');
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }

  const reportPath = path.join(reportsDir, `benchmark-${Date.now()}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log(`Report saved to: ${reportPath}`);

  // Also save as latest
  const latestPath = path.join(reportsDir, 'benchmark-latest.json');
  fs.writeFileSync(latestPath, JSON.stringify(report, null, 2));
}

/**
 * Compare with baseline
 */
function compareWithBaseline(results: BenchmarkResult[]): void {
  const baselinePath = path.join(process.cwd(), 'reports', 'benchmark-baseline.json');

  if (!fs.existsSync(baselinePath)) {
    console.log('No baseline found. Current results will be used as baseline.');
    fs.copyFileSync(
      path.join(process.cwd(), 'reports', 'benchmark-latest.json'),
      baselinePath
    );
    return;
  }

  const baseline: BenchmarkReport = JSON.parse(fs.readFileSync(baselinePath, 'utf-8'));

  console.log('\n=== Comparison with Baseline ===\n');
  console.log('| Benchmark | Current | Baseline | Change |');
  console.log('|-----------|---------|----------|--------|');

  for (const result of results) {
    const baselineResult = baseline.results.find(r => r.name === result.name);
    if (baselineResult) {
      const change = ((result.avgTime - baselineResult.avgTime) / baselineResult.avgTime) * 100;
      const changeStr = change > 0 ? `+${change.toFixed(1)}%` : `${change.toFixed(1)}%`;
      const changeColor = change > 10 ? 'SLOWER' : change < -10 ? 'FASTER' : 'SAME';

      console.log(
        `| ${result.name.padEnd(25)} | ${result.avgTime.toFixed(2).padStart(7)} | ${baselineResult.avgTime.toFixed(2).padStart(8)} | ${changeStr.padStart(6)} |`
      );
    }
  }

  console.log('\n================================\n');
}

/**
 * Main function
 */
async function main(): Promise<void> {
  console.log('Starting benchmarks...\n');

  const allResults: BenchmarkResult[] = [];

  // Run all benchmark suites
  console.log('Running canvas operation benchmarks...');
  const canvasOpResults = await runCanvasOperationBenchmarks();
  allResults.push(...canvasOpResults);

  console.log('Running canvas loading benchmarks...');
  const loadingResults = await runCanvasLoadingBenchmarks();
  allResults.push(...loadingResults);

  console.log('Running serialization benchmarks...');
  const serializationResults = await runSerializationBenchmarks();
  allResults.push(...serializationResults);

  // Print and save results
  printResults(allResults);
  saveReport(allResults);
  compareWithBaseline(allResults);

  // Exit with error if any benchmark failed
  const hasFailed = allResults.some(r => !r.passed);
  if (hasFailed) {
    console.error('Some benchmarks failed!');
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}

export { runBenchmark, BenchmarkResult, BenchmarkReport };
