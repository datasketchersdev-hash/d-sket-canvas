/**
 * #1164 Wire-Level TDD Step 2: SSE Schema Snapshot Tests
 *
 * fixtures/sse/*.json에 캡처된 BE wire format을
 * sseEventSchema로 파싱하여 회귀 감지.
 *
 * 새 fixture 추가 시 자동으로 테스트 커버리지 확대.
 */

import { describe, it, expect } from 'vitest';
import { sseEventSchema } from '../sseSchema';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// Resolve from packages/frontend/src/lib/api/__tests__/ → project root fixtures/sse/
const FIXTURE_DIR = join(__dirname, '..', '..', '..', '..', '..', '..', 'fixtures', 'sse');

interface SSEFixture {
  diagramType?: string;
  capturedAt: string;
  source: string;
  events: unknown[];
}

function loadFixture(filename: string): SSEFixture {
  const raw = readFileSync(join(FIXTURE_DIR, filename), 'utf-8');
  return JSON.parse(raw);
}

function getFixtureFiles(): string[] {
  return readdirSync(FIXTURE_DIR).filter((f) => f.endsWith('.json'));
}

describe('SSE Wire Fixture Snapshot Tests (#1164)', () => {
  const fixtureFiles = getFixtureFiles();

  for (const file of fixtureFiles) {
    describe(`fixture: ${file}`, () => {
      const fixture = loadFixture(file);

      it(`모든 이벤트가 sseEventSchema 파싱 성공 (${fixture.events.length}건)`, () => {
        const failures: { index: number; type: string; error: string }[] = [];

        for (let i = 0; i < fixture.events.length; i++) {
          const event = fixture.events[i] as Record<string, unknown>;
          const result = sseEventSchema.safeParse(event);

          if (!result.success) {
            failures.push({
              index: i,
              type: String(event.type ?? 'unknown'),
              error: result.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; '),
            });
          }
        }

        if (failures.length > 0) {
          console.log(`\n❌ ${file} — ${failures.length}/${fixture.events.length} 실패:`);
          for (const f of failures) {
            console.log(`  [${f.index}] ${f.type}: ${f.error}`);
          }
        }

        expect(failures).toHaveLength(0);
      });

      // Node events: id 필수
      it('모든 node 이벤트에 id 존재', () => {
        const nodeEvents = fixture.events.filter(
          (e: any) => e.type === 'node',
        ) as Array<{ node: { id?: string } }>;

        for (const evt of nodeEvents) {
          expect(typeof evt.node?.id).toBe('string');
          expect(evt.node.id).not.toBe('');
        }
      });

      // Edge events: source 또는 fromNode 존재
      it('모든 edge 이벤트에 연결 정보 존재 (source/target 또는 fromNode/toNode)', () => {
        const edgeEvents = fixture.events.filter(
          (e: any) => e.type === 'edge',
        ) as Array<{ edge: Record<string, unknown> }>;

        for (const evt of edgeEvents) {
          const hasFromTo = evt.edge.fromNode && evt.edge.toNode;
          const hasSourceTarget = evt.edge.source && evt.edge.target;
          expect(hasFromTo || hasSourceTarget).toBeTruthy();
        }
      });

      // Complete events: result.nodes/edges 배열 존재
      it('complete 이벤트에 result.nodes/edges 배열 존재', () => {
        const completeEvents = fixture.events.filter(
          (e: any) => e.type === 'complete',
        ) as Array<{ result?: { nodes?: unknown[]; edges?: unknown[] } }>;

        for (const evt of completeEvents) {
          expect(Array.isArray(evt.result?.nodes)).toBe(true);
          expect(Array.isArray(evt.result?.edges)).toBe(true);
        }
      });

      // 노드 좌표 분산 — 중첩 감지
      if (fixture.diagramType && fixture.diagramType !== 'error') {
        it('node 좌표가 분산됨 (모두 (0,0) 아님)', () => {
          const nodeEvents = fixture.events.filter(
            (e: any) => e.type === 'node',
          ) as Array<{ node: { x?: number; y?: number } }>;

          if (nodeEvents.length <= 1) return;

          const coords = nodeEvents.map((e) => ({
            x: e.node.x ?? 0,
            y: e.node.y ?? 0,
          }));

          const allSame = coords.every(
            (c) => c.x === coords[0].x && c.y === coords[0].y,
          );
          expect(allSame).toBe(false);
        });
      }
    });
  }
});
