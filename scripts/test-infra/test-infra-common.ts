import * as fs from 'node:fs';
import * as path from 'node:path';

export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const FIXTURES_DIR = path.join(ROOT_DIR, 'fixtures');
export const TEST_RESULTS_DIR = path.join(ROOT_DIR, 'test-results');

export function loadJSON<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
