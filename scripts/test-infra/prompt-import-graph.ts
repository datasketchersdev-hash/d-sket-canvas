#!/usr/bin/env -S pnpm dlx tsx
/**
 * Prompt Import Graph (#1281)
 *
 * packages/prompts/*.yaml의 consumers 필드를 읽어
 * 어느 서비스가 어느 프롬프트를 사용하는지 그래프를 출력한다.
 *
 * Usage:
 *   pnpm dlx tsx scripts/test-infra/prompt-import-graph.ts
 *   pnpm dlx tsx scripts/test-infra/prompt-import-graph.ts --json
 *   pnpm dlx tsx scripts/test-infra/prompt-import-graph.ts --affected packages/backend/src/modules/ai/prompts/templates.ts
 */

import * as fs from 'fs';
import * as path from 'path';

const PROMPTS_DIR = path.resolve(__dirname, '../../packages/prompts');

interface PromptMeta {
  id: string;
  version: string;
  description: string;
  consumers: string[];
}

function parseYamlSimple(content: string): Record<string, unknown> {
  // Minimal YAML parser for our simple format
  const result: Record<string, unknown> = {};
  let currentKey = '';
  let currentList: string[] | null = null;

  for (const line of content.split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;

    const kvMatch = line.match(/^(\w[\w_]*)\s*:\s*(.+)$/);
    if (kvMatch) {
      if (currentList && currentKey) {
        result[currentKey] = currentList;
        currentList = null;
      }
      const [, key, val] = kvMatch;
      result[key] = val.replace(/^["']|["']$/g, '');
      currentKey = key;
      continue;
    }

    const listStart = line.match(/^(\w[\w_]*)\s*:\s*$/);
    if (listStart) {
      if (currentList && currentKey) result[currentKey] = currentList;
      currentKey = listStart[1];
      currentList = [];
      continue;
    }

    const listItem = line.match(/^\s+-\s+(.+)$/);
    if (listItem && currentList !== null) {
      currentList.push(listItem[1].replace(/^["']|["']$/g, ''));
    }
  }

  if (currentList && currentKey) result[currentKey] = currentList;
  return result;
}

function loadPromptMeta(filePath: string): PromptMeta | null {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const parsed = parseYamlSimple(content);
    return {
      id: String(parsed.id ?? path.basename(filePath, '.yaml')),
      version: String(parsed.version ?? '0.0.0'),
      description: String(parsed.description ?? ''),
      consumers: Array.isArray(parsed.consumers) ? parsed.consumers : [],
    };
  } catch {
    return null;
  }
}

function main() {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const affectedIdx = args.indexOf('--affected');
  const affectedFile = affectedIdx >= 0 ? args[affectedIdx + 1] : null;

  const yamlFiles = fs.readdirSync(PROMPTS_DIR).filter(f => f.endsWith('.yaml') && !f.includes('promptfoo'));
  const prompts: PromptMeta[] = [];

  for (const file of yamlFiles) {
    const meta = loadPromptMeta(path.join(PROMPTS_DIR, file));
    if (meta) prompts.push(meta);
  }

  if (affectedFile) {
    // Show which prompts are affected by a file change
    const affected = prompts.filter(p =>
      p.consumers.some(c => affectedFile.includes(c) || c.includes(affectedFile)),
    );
    if (jsonOutput) {
      console.log(JSON.stringify(affected, null, 2));
    } else {
      if (affected.length === 0) {
        console.log(`No prompts affected by: ${affectedFile}`);
      } else {
        console.log(`Prompts affected by: ${affectedFile}`);
        for (const p of affected) {
          console.log(`  - ${p.id} (v${p.version}): ${p.description}`);
        }
      }
    }
    return;
  }

  // Full import graph
  if (jsonOutput) {
    const graph: Record<string, string[]> = {};
    for (const p of prompts) graph[p.id] = p.consumers;
    console.log(JSON.stringify(graph, null, 2));
    return;
  }

  console.log('=== Prompt Import Graph ===\n');
  for (const p of prompts) {
    console.log(`📝 ${p.id} (v${p.version})`);
    console.log(`   ${p.description}`);
    if (p.consumers.length === 0) {
      console.log('   └── (no consumers)');
    } else {
      for (let i = 0; i < p.consumers.length; i++) {
        const prefix = i === p.consumers.length - 1 ? '└──' : '├──';
        console.log(`   ${prefix} ${p.consumers[i]}`);
      }
    }
    console.log('');
  }
}

main();
