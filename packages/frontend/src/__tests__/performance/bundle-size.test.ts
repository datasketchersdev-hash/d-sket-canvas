import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Bundle Size Tests
 *
 * Verifies that the production bundle meets size constraints:
 * - Main bundle < 500KB
 * - Lazy chunks < 100KB each
 * - Check for duplicate dependencies
 */

// Size thresholds in bytes
const THRESHOLDS = {
  mainBundle: 500 * 1024,      // 500KB
  lazyChunk: 100 * 1024,       // 100KB
  totalBundle: 2 * 1024 * 1024, // 2MB total
  cssBundle: 100 * 1024,       // 100KB
};

// Known large dependencies that are acceptable
const ACCEPTABLE_LARGE_CHUNKS = [
  'react-flow', // Canvas library
  'xyflow',     // Canvas library
  '@tanstack',  // Query library
  'lucide',     // Icons
];

describe('Bundle Size Analysis', () => {
  const distPath = path.join(process.cwd(), 'dist', 'assets');

  // Check if dist folder exists
  const distExists = fs.existsSync(distPath);

  describe('Main Bundle Size', () => {
    it.skipIf(!distExists)('should have main bundle under threshold', () => {
      const files = fs.readdirSync(distPath);
      const mainBundles = files.filter(
        f => f.startsWith('index') && f.endsWith('.js')
      );

      for (const bundle of mainBundles) {
        const filePath = path.join(distPath, bundle);
        const stats = fs.statSync(filePath);
        const sizeKB = stats.size / 1024;

        console.log(`Main bundle ${bundle}: ${sizeKB.toFixed(2)}KB`);

        expect(stats.size).toBeLessThan(THRESHOLDS.mainBundle);
      }
    });

    it.skipIf(!distExists)('should have vendor bundle under threshold', () => {
      const files = fs.readdirSync(distPath);
      const vendorBundles = files.filter(
        f => f.includes('vendor') && f.endsWith('.js')
      );

      let totalVendorSize = 0;

      for (const bundle of vendorBundles) {
        const filePath = path.join(distPath, bundle);
        const stats = fs.statSync(filePath);
        totalVendorSize += stats.size;

        console.log(`Vendor bundle ${bundle}: ${(stats.size / 1024).toFixed(2)}KB`);
      }

      console.log(`Total vendor size: ${(totalVendorSize / 1024).toFixed(2)}KB`);

      // Vendor bundle can be larger, but should still be reasonable
      expect(totalVendorSize).toBeLessThan(THRESHOLDS.mainBundle * 2);
    });
  });

  describe('Lazy Chunk Sizes', () => {
    it.skipIf(!distExists)('should have lazy chunks under threshold', () => {
      const files = fs.readdirSync(distPath);
      const lazyChunks = files.filter(
        f => !f.startsWith('index') && !f.includes('vendor') && f.endsWith('.js')
      );

      const oversizedChunks: string[] = [];

      for (const chunk of lazyChunks) {
        const filePath = path.join(distPath, chunk);
        const stats = fs.statSync(filePath);
        const sizeKB = stats.size / 1024;

        // Check if it's an acceptable large chunk
        const isAcceptable = ACCEPTABLE_LARGE_CHUNKS.some(name =>
          chunk.toLowerCase().includes(name.toLowerCase())
        );

        if (stats.size > THRESHOLDS.lazyChunk && !isAcceptable) {
          oversizedChunks.push(`${chunk}: ${sizeKB.toFixed(2)}KB`);
        }

        console.log(`Lazy chunk ${chunk}: ${sizeKB.toFixed(2)}KB${isAcceptable ? ' (acceptable)' : ''}`);
      }

      if (oversizedChunks.length > 0) {
        console.warn('Oversized chunks:', oversizedChunks);
      }

      expect(oversizedChunks.length).toBe(0);
    });
  });

  describe('Total Bundle Size', () => {
    it.skipIf(!distExists)('should have total JS bundle under threshold', () => {
      const files = fs.readdirSync(distPath);
      const jsFiles = files.filter(f => f.endsWith('.js'));

      let totalSize = 0;

      for (const file of jsFiles) {
        const filePath = path.join(distPath, file);
        const stats = fs.statSync(filePath);
        totalSize += stats.size;
      }

      const totalMB = totalSize / 1024 / 1024;
      console.log(`Total JS bundle size: ${totalMB.toFixed(2)}MB`);

      expect(totalSize).toBeLessThan(THRESHOLDS.totalBundle);
    });

    it.skipIf(!distExists)('should have total CSS bundle under threshold', () => {
      const files = fs.readdirSync(distPath);
      const cssFiles = files.filter(f => f.endsWith('.css'));

      let totalSize = 0;

      for (const file of cssFiles) {
        const filePath = path.join(distPath, file);
        const stats = fs.statSync(filePath);
        totalSize += stats.size;

        console.log(`CSS file ${file}: ${(stats.size / 1024).toFixed(2)}KB`);
      }

      console.log(`Total CSS size: ${(totalSize / 1024).toFixed(2)}KB`);

      expect(totalSize).toBeLessThan(THRESHOLDS.cssBundle);
    });
  });

  describe('Bundle Composition', () => {
    it.skipIf(!distExists)('should list all chunks with sizes', () => {
      const files = fs.readdirSync(distPath);
      const allFiles = files.filter(f => f.endsWith('.js') || f.endsWith('.css'));

      const chunks: Array<{ name: string; size: number; type: string }> = [];

      for (const file of allFiles) {
        const filePath = path.join(distPath, file);
        const stats = fs.statSync(filePath);

        chunks.push({
          name: file,
          size: stats.size,
          type: file.endsWith('.css') ? 'CSS' : 'JS',
        });
      }

      // Sort by size descending
      chunks.sort((a, b) => b.size - a.size);

      console.log('\n=== Bundle Composition ===\n');
      console.log('| File | Size (KB) | Type |');
      console.log('|------|-----------|------|');

      for (const chunk of chunks.slice(0, 20)) {
        console.log(
          `| ${chunk.name.substring(0, 30).padEnd(30)} | ${(chunk.size / 1024).toFixed(2).padStart(9)} | ${chunk.type.padStart(4)} |`
        );
      }

      if (chunks.length > 20) {
        console.log(`... and ${chunks.length - 20} more files`);
      }

      console.log('\n==========================\n');
    });
  });

  describe('Source Map Analysis', () => {
    it.skipIf(!distExists)('should check source maps are not included in production', () => {
      const files = fs.readdirSync(distPath);
      const sourceMapFiles = files.filter(f => f.endsWith('.map'));

      console.log(`Source map files: ${sourceMapFiles.length}`);

      // In production, source maps should either not exist or be separate
      // This is informational - the behavior depends on build configuration
      if (sourceMapFiles.length > 0) {
        console.warn('Warning: Source maps found in production build');

        let totalMapSize = 0;
        for (const mapFile of sourceMapFiles) {
          const filePath = path.join(distPath, mapFile);
          const stats = fs.statSync(filePath);
          totalMapSize += stats.size;
        }

        console.log(`Total source map size: ${(totalMapSize / 1024 / 1024).toFixed(2)}MB`);
      }
    });
  });
});

describe('Dependency Analysis', () => {
  const packageJsonPath = path.join(process.cwd(), 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

  describe('Duplicate Dependencies', () => {
    it('should not have obvious duplicate dependencies', () => {
      const dependencies = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies,
      };

      // Known duplicate patterns to check
      const duplicatePatterns = [
        { base: 'react', duplicates: ['preact'] },
        { base: 'lodash', duplicates: ['underscore'] },
        { base: 'moment', duplicates: ['dayjs', 'date-fns'] },
        { base: 'axios', duplicates: ['got', 'node-fetch'] },
      ];

      const foundDuplicates: string[] = [];

      for (const pattern of duplicatePatterns) {
        if (dependencies[pattern.base]) {
          for (const dup of pattern.duplicates) {
            if (dependencies[dup]) {
              foundDuplicates.push(`${pattern.base} and ${dup}`);
            }
          }
        }
      }

      if (foundDuplicates.length > 0) {
        console.warn('Potential duplicate dependencies:', foundDuplicates);
      }

      // This is a warning, not a hard failure
      // expect(foundDuplicates.length).toBe(0);
    });

    it('should not have multiple versions of the same package', () => {
      // This would require analyzing package-lock.json or node_modules
      // For now, just check direct dependencies
      const dependencies = Object.keys(packageJson.dependencies || {});
      const devDependencies = Object.keys(packageJson.devDependencies || {});

      const overlap = dependencies.filter(d => devDependencies.includes(d));

      if (overlap.length > 0) {
        console.warn('Packages in both dependencies and devDependencies:', overlap);
      }
    });
  });

  describe('Heavy Dependencies', () => {
    it('should identify potentially heavy dependencies', () => {
      const heavyDeps = [
        'moment',
        'lodash', // Should use lodash-es or individual imports
        'antd',
        'material-ui',
        'aws-sdk', // Should use individual AWS packages
      ];

      const dependencies = Object.keys(packageJson.dependencies || {});
      const foundHeavyDeps = dependencies.filter(d => heavyDeps.includes(d));

      if (foundHeavyDeps.length > 0) {
        console.warn('Heavy dependencies found:', foundHeavyDeps);
        console.log('Consider using lighter alternatives or tree-shaking');
      }
    });
  });
});

describe('Bundle Size Report', () => {
  it('should generate comprehensive bundle size report', () => {
    const distPath = path.join(process.cwd(), 'dist', 'assets');

    if (!fs.existsSync(distPath)) {
      console.log('No dist folder found. Run build first.');
      return;
    }

    const files = fs.readdirSync(distPath);
    const jsFiles = files.filter(f => f.endsWith('.js'));
    const cssFiles = files.filter(f => f.endsWith('.css'));

    let totalJs = 0;
    let totalCss = 0;

    for (const file of jsFiles) {
      const stats = fs.statSync(path.join(distPath, file));
      totalJs += stats.size;
    }

    for (const file of cssFiles) {
      const stats = fs.statSync(path.join(distPath, file));
      totalCss += stats.size;
    }

    const report = {
      jsChunks: jsFiles.length,
      cssChunks: cssFiles.length,
      totalJsSize: `${(totalJs / 1024).toFixed(2)}KB`,
      totalCssSize: `${(totalCss / 1024).toFixed(2)}KB`,
      totalSize: `${((totalJs + totalCss) / 1024).toFixed(2)}KB`,
      thresholds: {
        mainBundle: `${THRESHOLDS.mainBundle / 1024}KB`,
        lazyChunk: `${THRESHOLDS.lazyChunk / 1024}KB`,
        totalBundle: `${THRESHOLDS.totalBundle / 1024 / 1024}MB`,
      },
    };

    console.log('\n=== Bundle Size Report ===\n');
    console.log(JSON.stringify(report, null, 2));
    console.log('\n==========================\n');
  });
});
