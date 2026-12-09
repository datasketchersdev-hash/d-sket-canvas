#!/usr/bin/env node

/**
 * Bundle Analysis Script
 *
 * Reads the Vite production output, separates initial assets from async chunks
 * using index.html, prints a size report, and can enforce CI budgets.
 *
 * Usage:
 *   node scripts/analyze-bundle.js
 *   node scripts/analyze-bundle.js --strict --json dist/bundle-report.json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_DIST_PATH = path.join(__dirname, '..', 'dist');
const DEFAULT_BUDGETS = {
  maxInitialJsGzip: 330 * 1024,
  maxInitialCssGzip: 60 * 1024,
  maxTotalInitialGzip: 400 * 1024,
  maxAsyncJsChunkGzip: 200 * 1024,
  maxAnyJsChunkRaw: 600 * 1024,
};

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
}

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

function normalizeAssetPath(value) {
  return decodeURIComponent(value)
    .replace(/^https?:\/\/[^/]+/u, '')
    .replace(/^\//u, '')
    .split('?')[0]
    .split('#')[0];
}

function getCompressedSize(filePath, algorithm) {
  const content = fs.readFileSync(filePath);
  return algorithm === 'brotli'
    ? zlib.brotliCompressSync(content).length
    : zlib.gzipSync(content).length;
}

function getAllFiles(dir, files = []) {
  if (!fs.existsSync(dir)) return files;

  for (const item of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, item);
    if (fs.statSync(fullPath).isDirectory()) {
      getAllFiles(fullPath, files);
    } else {
      files.push(fullPath);
    }
  }

  return files;
}

function getInitialAssets(distPath) {
  const indexPath = path.join(distPath, 'index.html');
  if (!fs.existsSync(indexPath)) return new Set();

  const html = fs.readFileSync(indexPath, 'utf8');
  const initialAssets = new Set();
  const patterns = [
    /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"']+)["'][^>]*>/giu,
    /<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+)["'][^>]*>/giu,
    /<link\b[^>]*\brel=["']stylesheet["'][^>]*\bhref=["']([^"']+)["'][^>]*>/giu,
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const asset = match[1];
      if (asset && !asset.startsWith('http')) {
        initialAssets.add(normalizeAssetPath(asset));
      }
    }
  }

  return initialAssets;
}

function analyzeFiles(distPath) {
  const initialAssets = getInitialAssets(distPath);
  const files = getAllFiles(distPath);
  const assets = files.map((filePath) => {
    const relativePath = toPosixPath(path.relative(distPath, filePath));
    const stats = fs.statSync(filePath);
    const type = relativePath.endsWith('.js')
      ? 'js'
      : relativePath.endsWith('.css')
        ? 'css'
        : 'other';

    return {
      name: relativePath,
      type,
      size: stats.size,
      gzip: type === 'js' || type === 'css' ? getCompressedSize(filePath, 'gzip') : 0,
      brotli: type === 'js' || type === 'css' ? getCompressedSize(filePath, 'brotli') : 0,
      isInitial: initialAssets.has(relativePath),
    };
  });

  const jsAssets = assets.filter((asset) => asset.type === 'js');
  const cssAssets = assets.filter((asset) => asset.type === 'css');
  const initialJsAssets = jsAssets.filter((asset) => asset.isInitial);
  const initialCssAssets = cssAssets.filter((asset) => asset.isInitial);
  const asyncJsAssets = jsAssets.filter((asset) => !asset.isInitial);

  const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);
  const largest = (items, key) => items.reduce((current, item) => (item[key] > current[key] ? item : current), { name: '', [key]: 0 });

  return {
    generatedAt: new Date().toISOString(),
    distPath,
    assets: assets.sort((a, b) => b.size - a.size),
    initialAssets: assets.filter((asset) => asset.isInitial).map((asset) => asset.name).sort(),
    asyncAssets: assets.filter((asset) => !asset.isInitial && (asset.type === 'js' || asset.type === 'css')).map((asset) => asset.name).sort(),
    totals: {
      fileCount: files.length,
      jsRaw: sum(jsAssets, 'size'),
      jsGzip: sum(jsAssets, 'gzip'),
      jsBrotli: sum(jsAssets, 'brotli'),
      cssRaw: sum(cssAssets, 'size'),
      cssGzip: sum(cssAssets, 'gzip'),
      cssBrotli: sum(cssAssets, 'brotli'),
      initialJsGzip: sum(initialJsAssets, 'gzip'),
      initialCssGzip: sum(initialCssAssets, 'gzip'),
      totalInitialGzip: sum(initialJsAssets, 'gzip') + sum(initialCssAssets, 'gzip'),
      largestAsyncJsChunkGzip: largest(asyncJsAssets, 'gzip').gzip,
      largestJsChunkRaw: largest(jsAssets, 'size').size,
    },
  };
}

function buildBudgets(report, budgets) {
  return [
    {
      name: 'Initial JS (gzip)',
      current: report.totals.initialJsGzip,
      budget: budgets.maxInitialJsGzip,
    },
    {
      name: 'Initial CSS (gzip)',
      current: report.totals.initialCssGzip,
      budget: budgets.maxInitialCssGzip,
    },
    {
      name: 'Total Initial (gzip)',
      current: report.totals.totalInitialGzip,
      budget: budgets.maxTotalInitialGzip,
    },
    {
      name: 'Largest Async JS Chunk (gzip)',
      current: report.totals.largestAsyncJsChunkGzip,
      budget: budgets.maxAsyncJsChunkGzip,
    },
    {
      name: 'Largest JS Chunk (raw)',
      current: report.totals.largestJsChunkRaw,
      budget: budgets.maxAnyJsChunkRaw,
    },
  ].map((budget) => ({
    ...budget,
    passed: budget.current <= budget.budget,
    ratio: budget.budget === 0 ? Infinity : budget.current / budget.budget,
  }));
}

function buildSuggestions(report) {
  const largeRawChunks = report.assets.filter((asset) => asset.type === 'js' && asset.size > 100 * 1024);
  const sourceMaps = report.assets.filter((asset) => asset.name.endsWith('.map'));
  const suggestions = [];

  if (largeRawChunks.length > 0) {
    suggestions.push({
      issue: `${largeRawChunks.length} JS chunk(s) exceed 100KB raw`,
      suggestion: 'Review usage data before further splitting lazy editor/Mermaid chunks.',
      files: largeRawChunks.map((asset) => asset.name),
    });
  }

  if (sourceMaps.length > 0) {
    suggestions.push({
      issue: `${sourceMaps.length} source map file(s) found`,
      suggestion: 'Host source maps separately if production distribution size matters.',
      files: sourceMaps.map((asset) => asset.name),
    });
  }

  return suggestions;
}

function printAssetSection(title, assets) {
  console.log(`\n${title}:`);
  console.log('-'.repeat(title.length + 1));

  if (assets.length === 0) {
    console.log('   (none)');
    return;
  }

  for (const asset of assets) {
    const prefix = asset.size > 100 * 1024 ? '⚠️  ' : '   ';
    console.log(`${prefix}${asset.name}${asset.isInitial ? ' [initial]' : ''}`);
    console.log(`      Raw: ${formatBytes(asset.size)} | Gzip: ${formatBytes(asset.gzip)} | Brotli: ${formatBytes(asset.brotli)}`);
  }
}

function printReport(report) {
  const jsAssets = report.assets.filter((asset) => asset.type === 'js');
  const cssAssets = report.assets.filter((asset) => asset.type === 'css');

  console.log('\n========================================');
  console.log('  D-SKET Canvas Bundle Analysis Report');
  console.log('========================================');

  printAssetSection('Initial JavaScript', jsAssets.filter((asset) => asset.isInitial).sort((a, b) => b.size - a.size));
  printAssetSection('Async JavaScript', jsAssets.filter((asset) => !asset.isInitial).sort((a, b) => b.size - a.size));
  printAssetSection('CSS Bundles', cssAssets.sort((a, b) => b.size - a.size));

  console.log('\n========================================');
  console.log('  Summary');
  console.log('========================================');
  console.log(`   Total JS: Raw ${formatBytes(report.totals.jsRaw)} | Gzip ${formatBytes(report.totals.jsGzip)} | Brotli ${formatBytes(report.totals.jsBrotli)}`);
  console.log(`   Total CSS: Raw ${formatBytes(report.totals.cssRaw)} | Gzip ${formatBytes(report.totals.cssGzip)} | Brotli ${formatBytes(report.totals.cssBrotli)}`);
  console.log(`   Initial JS Gzip: ${formatBytes(report.totals.initialJsGzip)}`);
  console.log(`   Initial CSS Gzip: ${formatBytes(report.totals.initialCssGzip)}`);
  console.log(`   Total Initial Gzip: ${formatBytes(report.totals.totalInitialGzip)}`);
  console.log(`   File Count: ${report.totals.fileCount} files`);
}

function printSuggestions(suggestions) {
  console.log('\n========================================');
  console.log('  Optimization Suggestions');
  console.log('========================================\n');

  if (suggestions.length === 0) {
    console.log('   No optimization suggestions. Bundle looks good!');
    return;
  }

  suggestions.forEach((suggestion, index) => {
    console.log(`   ${index + 1}. ${suggestion.issue}`);
    console.log(`      Suggestion: ${suggestion.suggestion}`);
    if (suggestion.files.length > 0) {
      console.log(`      Files: ${suggestion.files.join(', ')}`);
    }
    console.log('');
  });
}

function printBudgets(budgets) {
  console.log('========================================');
  console.log('  Performance Budget');
  console.log('========================================\n');

  for (const budget of budgets) {
    const percentage = budget.budget === 0 ? '∞' : `${(budget.ratio * 100).toFixed(1)}%`;
    const status = budget.passed ? '✅' : '❌';
    console.log(`   ${status} ${budget.name}: ${formatBytes(budget.current)} / ${formatBytes(budget.budget)} (${percentage})`);
  }
  console.log('');
}

function parseArgs(argv) {
  const options = {
    distPath: DEFAULT_DIST_PATH,
    jsonPath: null,
    strict: false,
    budgets: { ...DEFAULT_BUDGETS },
  };

  const readValue = (index, flag) => {
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new Error(`${flag} requires a value`);
    }
    return value;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--dist':
        options.distPath = path.resolve(readValue(i, arg));
        i += 1;
        break;
      case '--json':
        options.jsonPath = path.resolve(readValue(i, arg));
        i += 1;
        break;
      case '--strict':
        options.strict = true;
        break;
      case '--max-initial-js-gzip':
        options.budgets.maxInitialJsGzip = Number(readValue(i, arg));
        i += 1;
        break;
      case '--max-initial-css-gzip':
        options.budgets.maxInitialCssGzip = Number(readValue(i, arg));
        i += 1;
        break;
      case '--max-total-initial-gzip':
        options.budgets.maxTotalInitialGzip = Number(readValue(i, arg));
        i += 1;
        break;
      case '--max-async-js-chunk-gzip':
        options.budgets.maxAsyncJsChunkGzip = Number(readValue(i, arg));
        i += 1;
        break;
      case '--max-any-js-chunk-raw':
        options.budgets.maxAnyJsChunkRaw = Number(readValue(i, arg));
        i += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(options.distPath)) {
    console.error(`Error: dist folder not found: ${options.distPath}. Run "pnpm build" first.\n`);
    process.exit(1);
  }

  const report = analyzeFiles(options.distPath);
  const budgets = buildBudgets(report, options.budgets);
  const suggestions = buildSuggestions(report);
  const output = { ...report, budgets, suggestions };

  printReport(report);
  printSuggestions(suggestions);
  printBudgets(budgets);

  if (options.jsonPath) {
    fs.mkdirSync(path.dirname(options.jsonPath), { recursive: true });
    fs.writeFileSync(options.jsonPath, `${JSON.stringify(output, null, 2)}\n`);
    console.log(`Bundle report written: ${options.jsonPath}\n`);
  }

  if (options.strict && budgets.some((budget) => !budget.passed)) {
    process.exit(1);
  }
}

main();
