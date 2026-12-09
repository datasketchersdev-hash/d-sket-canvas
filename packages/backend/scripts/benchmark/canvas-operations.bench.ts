/**
 * Canvas Operations Benchmark
 *
 * Detailed benchmarks for canvas-related operations.
 * Usage: pnpm exec ts-node scripts/benchmark/canvas-operations.bench.ts
 */

import { runBenchmark, BenchmarkResult } from './run-benchmarks';

// Performance targets (in milliseconds)
const TARGETS = {
  createNode: 10,
  updateNode: 5,
  deleteNode: 5,
  batchCreateNodes: 100,
  batchUpdateNodes: 50,
  batchDeleteNodes: 30,
  moveNode: 3,
  resizeNode: 3,
  connectNodes: 5,
  disconnectNodes: 3,
  loadCanvas100: 100,
  loadCanvas500: 300,
  loadCanvas1000: 500,
  saveCanvas100: 150,
  saveCanvas500: 400,
  saveCanvas1000: 800,
  undoOperation: 5,
  redoOperation: 5,
  copyNodes: 10,
  pasteNodes: 20,
  duplicateNodes: 15,
  groupNodes: 10,
  ungroupNodes: 8,
};

/**
 * Generate a node object
 */
function generateNode(id: string) {
  return {
    id,
    type: 'text',
    x: Math.random() * 2000,
    y: Math.random() * 2000,
    width: 250,
    height: 120,
    text: `Node ${id} with content`,
    color: String((Math.floor(Math.random() * 6)) + 1),
    style: {
      backgroundColor: '#ffffff',
      borderColor: '#000000',
      borderWidth: 1,
    },
  };
}

/**
 * Generate an edge object
 */
function generateEdge(id: string, fromNode: string, toNode: string) {
  return {
    id,
    fromNode,
    toNode,
    toEnd: 'arrow',
    style: {
      strokeColor: '#000000',
      strokeWidth: 2,
    },
  };
}

/**
 * Generate canvas data
 */
function generateCanvasData(nodeCount: number) {
  const nodes = [];
  const edges = [];

  for (let i = 0; i < nodeCount; i++) {
    nodes.push(generateNode(`node-${i}`));

    if (i > 0 && Math.random() > 0.3) {
      edges.push(generateEdge(`edge-${i}`, `node-${i - 1}`, `node-${i}`));
    }
  }

  return {
    id: `canvas-${Date.now()}`,
    name: 'Benchmark Canvas',
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: { gridEnabled: true, gridSize: 20 },
  };
}

/**
 * Simulate in-memory canvas store
 */
class CanvasStore {
  private nodes: Map<string, any> = new Map();
  private edges: Map<string, any> = new Map();
  private history: any[] = [];
  private historyIndex: number = -1;

  constructor(canvas?: any) {
    if (canvas) {
      canvas.nodes.forEach((n: any) => this.nodes.set(n.id, n));
      canvas.edges.forEach((e: any) => this.edges.set(e.id, e));
    }
  }

  addNode(node: any) {
    this.saveHistory();
    this.nodes.set(node.id, node);
  }

  updateNode(id: string, changes: any) {
    this.saveHistory();
    const node = this.nodes.get(id);
    if (node) {
      this.nodes.set(id, { ...node, ...changes });
    }
  }

  deleteNode(id: string) {
    this.saveHistory();
    this.nodes.delete(id);
    // Also delete connected edges
    this.edges.forEach((edge, edgeId) => {
      if (edge.fromNode === id || edge.toNode === id) {
        this.edges.delete(edgeId);
      }
    });
  }

  addEdge(edge: any) {
    this.saveHistory();
    this.edges.set(edge.id, edge);
  }

  deleteEdge(id: string) {
    this.saveHistory();
    this.edges.delete(id);
  }

  moveNode(id: string, x: number, y: number) {
    this.updateNode(id, { x, y });
  }

  resizeNode(id: string, width: number, height: number) {
    this.updateNode(id, { width, height });
  }

  private saveHistory() {
    const state = {
      nodes: new Map(this.nodes),
      edges: new Map(this.edges),
    };
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(state);
    this.historyIndex = this.history.length - 1;
  }

  undo() {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      const state = this.history[this.historyIndex];
      this.nodes = new Map(state.nodes);
      this.edges = new Map(state.edges);
    }
  }

  redo() {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      const state = this.history[this.historyIndex];
      this.nodes = new Map(state.nodes);
      this.edges = new Map(state.edges);
    }
  }

  copyNodes(ids: string[]) {
    return ids.map(id => this.nodes.get(id)).filter(Boolean);
  }

  pasteNodes(copiedNodes: any[], offsetX: number = 50, offsetY: number = 50) {
    copiedNodes.forEach((node, i) => {
      const newNode = {
        ...node,
        id: `node-paste-${Date.now()}-${i}`,
        x: node.x + offsetX,
        y: node.y + offsetY,
      };
      this.addNode(newNode);
    });
  }

  duplicateNodes(ids: string[]) {
    const copied = this.copyNodes(ids);
    this.pasteNodes(copied, 20, 20);
  }

  groupNodes(ids: string[]) {
    const groupId = `group-${Date.now()}`;
    ids.forEach(id => {
      const node = this.nodes.get(id);
      if (node) {
        this.nodes.set(id, { ...node, groupId });
      }
    });
    return groupId;
  }

  ungroupNodes(groupId: string) {
    this.nodes.forEach((node, id) => {
      if (node.groupId === groupId) {
        const { groupId: _, ...rest } = node;
        this.nodes.set(id, rest);
      }
    });
  }

  getNodes() {
    return Array.from(this.nodes.values());
  }

  getEdges() {
    return Array.from(this.edges.values());
  }

  toJSON() {
    return {
      nodes: this.getNodes(),
      edges: this.getEdges(),
    };
  }
}

/**
 * Run node operation benchmarks
 */
async function runNodeOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];
  let store = new CanvasStore();

  // Create node
  const createResult = await runBenchmark(
    'Create Node',
    () => {
      store.addNode(generateNode(`node-${Date.now()}`));
    },
    1000,
    TARGETS.createNode
  );
  results.push(createResult);

  // Reset store
  store = new CanvasStore(generateCanvasData(100));

  // Update node
  const updateResult = await runBenchmark(
    'Update Node',
    () => {
      store.updateNode('node-0', { text: `Updated ${Date.now()}` });
    },
    1000,
    TARGETS.updateNode
  );
  results.push(updateResult);

  // Move node
  const moveResult = await runBenchmark(
    'Move Node',
    () => {
      store.moveNode('node-0', Math.random() * 1000, Math.random() * 1000);
    },
    1000,
    TARGETS.moveNode
  );
  results.push(moveResult);

  // Resize node
  const resizeResult = await runBenchmark(
    'Resize Node',
    () => {
      store.resizeNode('node-0', 250 + Math.random() * 50, 120 + Math.random() * 30);
    },
    1000,
    TARGETS.resizeNode
  );
  results.push(resizeResult);

  // Delete node
  store = new CanvasStore(generateCanvasData(100));
  let deleteIndex = 0;
  const deleteResult = await runBenchmark(
    'Delete Node',
    () => {
      store.deleteNode(`node-${deleteIndex++ % 100}`);
    },
    100,
    TARGETS.deleteNode
  );
  results.push(deleteResult);

  return results;
}

/**
 * Run batch operation benchmarks
 */
async function runBatchOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  // Batch create
  const batchCreateResult = await runBenchmark(
    'Batch Create (50 nodes)',
    () => {
      const store = new CanvasStore();
      for (let i = 0; i < 50; i++) {
        store.addNode(generateNode(`batch-${i}`));
      }
    },
    100,
    TARGETS.batchCreateNodes
  );
  results.push(batchCreateResult);

  // Batch update
  const store = new CanvasStore(generateCanvasData(100));
  const batchUpdateResult = await runBenchmark(
    'Batch Update (50 nodes)',
    () => {
      for (let i = 0; i < 50; i++) {
        store.updateNode(`node-${i}`, { text: `Batch updated ${i}` });
      }
    },
    100,
    TARGETS.batchUpdateNodes
  );
  results.push(batchUpdateResult);

  return results;
}

/**
 * Run edge operation benchmarks
 */
async function runEdgeOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];
  const store = new CanvasStore(generateCanvasData(100));

  // Connect nodes
  const connectResult = await runBenchmark(
    'Connect Nodes',
    () => {
      store.addEdge(generateEdge(`edge-new-${Date.now()}`, 'node-0', 'node-1'));
    },
    1000,
    TARGETS.connectNodes
  );
  results.push(connectResult);

  // Disconnect nodes
  let edgeIndex = 0;
  const disconnectResult = await runBenchmark(
    'Disconnect Nodes',
    () => {
      store.deleteEdge(`edge-${edgeIndex++ % 50}`);
    },
    100,
    TARGETS.disconnectNodes
  );
  results.push(disconnectResult);

  return results;
}

/**
 * Run history operation benchmarks
 */
async function runHistoryOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];
  const store = new CanvasStore(generateCanvasData(100));

  // Make some changes to build history
  for (let i = 0; i < 50; i++) {
    store.updateNode(`node-${i % 100}`, { text: `Change ${i}` });
  }

  // Undo
  const undoResult = await runBenchmark(
    'Undo Operation',
    () => {
      store.undo();
    },
    50,
    TARGETS.undoOperation
  );
  results.push(undoResult);

  // Redo
  const redoResult = await runBenchmark(
    'Redo Operation',
    () => {
      store.redo();
    },
    50,
    TARGETS.redoOperation
  );
  results.push(redoResult);

  return results;
}

/**
 * Run clipboard operation benchmarks
 */
async function runClipboardOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];
  const store = new CanvasStore(generateCanvasData(100));

  // Copy nodes
  const copyResult = await runBenchmark(
    'Copy Nodes (10)',
    () => {
      store.copyNodes(['node-0', 'node-1', 'node-2', 'node-3', 'node-4',
                       'node-5', 'node-6', 'node-7', 'node-8', 'node-9']);
    },
    1000,
    TARGETS.copyNodes
  );
  results.push(copyResult);

  // Paste nodes
  const copied = store.copyNodes(['node-0', 'node-1', 'node-2']);
  const pasteResult = await runBenchmark(
    'Paste Nodes (3)',
    () => {
      store.pasteNodes(copied);
    },
    100,
    TARGETS.pasteNodes
  );
  results.push(pasteResult);

  // Duplicate nodes
  const duplicateResult = await runBenchmark(
    'Duplicate Nodes (5)',
    () => {
      store.duplicateNodes(['node-0', 'node-1', 'node-2', 'node-3', 'node-4']);
    },
    100,
    TARGETS.duplicateNodes
  );
  results.push(duplicateResult);

  return results;
}

/**
 * Run grouping operation benchmarks
 */
async function runGroupingOperationBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];
  const store = new CanvasStore(generateCanvasData(100));

  // Group nodes
  let groupId = '';
  const groupResult = await runBenchmark(
    'Group Nodes (10)',
    () => {
      groupId = store.groupNodes(['node-0', 'node-1', 'node-2', 'node-3', 'node-4',
                                  'node-5', 'node-6', 'node-7', 'node-8', 'node-9']);
    },
    100,
    TARGETS.groupNodes
  );
  results.push(groupResult);

  // Ungroup nodes
  const ungroupResult = await runBenchmark(
    'Ungroup Nodes',
    () => {
      store.ungroupNodes(groupId);
    },
    100,
    TARGETS.ungroupNodes
  );
  results.push(ungroupResult);

  return results;
}

/**
 * Run canvas load/save benchmarks
 */
async function runLoadSaveBenchmarks(): Promise<BenchmarkResult[]> {
  const results: BenchmarkResult[] = [];

  // Generate test data
  const canvas100 = generateCanvasData(100);
  const canvas500 = generateCanvasData(500);
  const canvas1000 = generateCanvasData(1000);

  const json100 = JSON.stringify(canvas100);
  const json500 = JSON.stringify(canvas500);
  const json1000 = JSON.stringify(canvas1000);

  // Load benchmarks
  const load100Result = await runBenchmark(
    'Load Canvas (100 nodes)',
    () => {
      const data = JSON.parse(json100);
      new CanvasStore(data);
    },
    100,
    TARGETS.loadCanvas100
  );
  results.push(load100Result);

  const load500Result = await runBenchmark(
    'Load Canvas (500 nodes)',
    () => {
      const data = JSON.parse(json500);
      new CanvasStore(data);
    },
    50,
    TARGETS.loadCanvas500
  );
  results.push(load500Result);

  const load1000Result = await runBenchmark(
    'Load Canvas (1000 nodes)',
    () => {
      const data = JSON.parse(json1000);
      new CanvasStore(data);
    },
    20,
    TARGETS.loadCanvas1000
  );
  results.push(load1000Result);

  // Save benchmarks
  const store100 = new CanvasStore(canvas100);
  const save100Result = await runBenchmark(
    'Save Canvas (100 nodes)',
    () => {
      JSON.stringify(store100.toJSON());
    },
    100,
    TARGETS.saveCanvas100
  );
  results.push(save100Result);

  const store500 = new CanvasStore(canvas500);
  const save500Result = await runBenchmark(
    'Save Canvas (500 nodes)',
    () => {
      JSON.stringify(store500.toJSON());
    },
    50,
    TARGETS.saveCanvas500
  );
  results.push(save500Result);

  const store1000 = new CanvasStore(canvas1000);
  const save1000Result = await runBenchmark(
    'Save Canvas (1000 nodes)',
    () => {
      JSON.stringify(store1000.toJSON());
    },
    20,
    TARGETS.saveCanvas1000
  );
  results.push(save1000Result);

  return results;
}

/**
 * Print results
 */
function printResults(title: string, results: BenchmarkResult[]): void {
  console.log(`\n=== ${title} ===\n`);
  console.log('| Operation | Avg (ms) | P95 (ms) | Target | Status |');
  console.log('|-----------|----------|----------|--------|--------|');

  for (const result of results) {
    const status = result.passed ? 'PASS' : 'FAIL';
    console.log(
      `| ${result.name.padEnd(25)} | ${result.avgTime.toFixed(2).padStart(8)} | ${result.p95.toFixed(2).padStart(8)} | ${result.target.toString().padStart(6)} | ${status.padStart(6)} |`
    );
  }
}

/**
 * Main function
 */
async function main(): Promise<void> {
  console.log('Starting Canvas Operations Benchmark...\n');

  const allResults: BenchmarkResult[] = [];

  // Run all benchmark suites
  const nodeResults = await runNodeOperationBenchmarks();
  printResults('Node Operations', nodeResults);
  allResults.push(...nodeResults);

  const batchResults = await runBatchOperationBenchmarks();
  printResults('Batch Operations', batchResults);
  allResults.push(...batchResults);

  const edgeResults = await runEdgeOperationBenchmarks();
  printResults('Edge Operations', edgeResults);
  allResults.push(...edgeResults);

  const historyResults = await runHistoryOperationBenchmarks();
  printResults('History Operations', historyResults);
  allResults.push(...historyResults);

  const clipboardResults = await runClipboardOperationBenchmarks();
  printResults('Clipboard Operations', clipboardResults);
  allResults.push(...clipboardResults);

  const groupingResults = await runGroupingOperationBenchmarks();
  printResults('Grouping Operations', groupingResults);
  allResults.push(...groupingResults);

  const loadSaveResults = await runLoadSaveBenchmarks();
  printResults('Load/Save Operations', loadSaveResults);
  allResults.push(...loadSaveResults);

  // Summary
  const passed = allResults.filter(r => r.passed).length;
  const failed = allResults.length - passed;

  console.log('\n=== Summary ===');
  console.log(`Total: ${allResults.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log('===============\n');

  if (failed > 0) {
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  main().catch(console.error);
}
