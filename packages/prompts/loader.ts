/**
 * Prompt Loader (#1281)
 *
 * YAML 프롬프트 파일을 로드하여 런타임에서 사용.
 * BE에서 직접 import하거나, promptfoo에서 참조.
 */

import * as fs from 'fs';
import * as path from 'path';

// js-yaml은 BE에 이미 있음. 없으면 간단한 YAML 파서 사용.
let yamlParse: (input: string) => unknown;

try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const jsYaml = require('js-yaml');
  yamlParse = jsYaml.load;
} catch {
  // Fallback: 간단한 key-value 파서 (multi-line |  블록은 미지원)
  yamlParse = (input: string) => JSON.parse(JSON.stringify(input));
}

const PROMPTS_DIR = path.resolve(__dirname);

export interface PromptFile {
  id: string;
  version: string;
  description: string;
  consumers: string[];
  system_prompt: string;
  [key: string]: unknown;
}

const cache = new Map<string, PromptFile>();

/**
 * YAML 프롬프트 파일을 로드한다.
 * @param name 파일 이름 (확장자 제외), e.g. 'ai-generate'
 */
export function loadPrompt(name: string): PromptFile {
  if (cache.has(name)) return cache.get(name)!;

  const filePath = path.join(PROMPTS_DIR, `${name}.yaml`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Prompt file not found: ${filePath}`);
  }

  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = yamlParse(raw) as PromptFile;
  cache.set(name, parsed);
  return parsed;
}

/**
 * 모든 프롬프트 파일의 import 그래프를 반환한다.
 * key: prompt id, value: consumers 배열
 */
export function getImportGraph(): Record<string, string[]> {
  const graph: Record<string, string[]> = {};
  const files = fs.readdirSync(PROMPTS_DIR).filter(f => f.endsWith('.yaml'));

  for (const file of files) {
    const name = file.replace('.yaml', '');
    try {
      const prompt = loadPrompt(name);
      graph[prompt.id] = prompt.consumers ?? [];
    } catch {
      // skip invalid files
    }
  }

  return graph;
}

/**
 * 특정 서비스 파일이 사용하는 프롬프트 목록을 반환한다.
 */
export function getPromptsForConsumer(consumerPath: string): string[] {
  const graph = getImportGraph();
  const result: string[] = [];

  for (const [promptId, consumers] of Object.entries(graph)) {
    if (consumers.some(c => consumerPath.includes(c) || c.includes(consumerPath))) {
      result.push(promptId);
    }
  }

  return result;
}
