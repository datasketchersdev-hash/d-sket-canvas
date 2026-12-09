/**
 * Sequence Diagram Semantic Validation Tests (#1179)
 *
 * Smoke tests for sequence diagram validation:
 * - Empty participant text rejection
 * - Action-named participant detection
 * - Same-column message chain detection
 * - Short prompt scenarios
 */

import { validateAndCleanCanvas } from '../canvas-json.utils';
import { DiagramType } from '../llm-provider.interface';
import { CanvasJsonResponse } from '../../prompts/templates';

function makeCanvas(nodes: any[], edges: any[] = []): CanvasJsonResponse {
  return { nodes, edges, summary: 'test' } as unknown as CanvasJsonResponse;
}

describe('Sequence semantic validation (#1179)', () => {
  it('warns on empty participant text', () => {
    const canvas = makeCanvas([
      { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: '' },
      { id: 'p2', type: 'text', x: 1, y: 0, width: 200, height: 70, text: 'Auth Service' },
    ]);
    const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
    expect(result.warnings.some(w => w.includes('empty text'))).toBe(true);
  });

  it('warns on action-named participants', () => {
    const canvas = makeCanvas([
      { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: 'Validate input' },
      { id: 'p2', type: 'text', x: 1, y: 0, width: 200, height: 70, text: 'Generate JWT' },
    ]);
    const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
    expect(result.warnings.some(w => w.includes('looks like an action'))).toBe(true);
  });

  it('warns on same-column message chain edges', () => {
    const canvas = makeCanvas(
      [
        { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: 'User' },
        { id: 'p2', type: 'text', x: 1, y: 0, width: 200, height: 70, text: 'Server' },
        { id: 'm1', type: 'text', x: 0, y: 1, width: 180, height: 50, text: 'Step 1' },
        { id: 'm2', type: 'text', x: 0, y: 2, width: 180, height: 50, text: 'Step 2' },
      ],
      [{ id: 'e1', fromNode: 'm1', toNode: 'm2' }],
    );
    const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
    expect(result.warnings.some(w => w.includes('Same-column message chain'))).toBe(true);
  });

  it('accepts properly structured sequence', () => {
    const canvas = makeCanvas(
      [
        { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: 'User' },
        { id: 'p2', type: 'text', x: 1, y: 0, width: 200, height: 70, text: 'Auth Service' },
        { id: 'p3', type: 'text', x: 2, y: 0, width: 200, height: 70, text: 'Database' },
        { id: 'm1', type: 'text', x: 0, y: 1, width: 180, height: 50, text: 'Enter credentials' },
        { id: 'm2', type: 'text', x: 1, y: 1, width: 180, height: 50, text: 'Receive request' },
        { id: 'm3', type: 'text', x: 1, y: 2, width: 180, height: 50, text: 'Query user' },
        { id: 'm4', type: 'text', x: 2, y: 2, width: 180, height: 50, text: 'Lookup user' },
      ],
      [
        { id: 'e1', fromNode: 'm1', toNode: 'm2', fromSide: 'right', toSide: 'left' },
        { id: 'e2', fromNode: 'm3', toNode: 'm4', fromSide: 'right', toSide: 'left' },
      ],
    );
    const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
    const seqWarnings = result.warnings.filter(w => w.startsWith('[sequence]'));
    // Should have no #1179 warnings (actor naming, chain edges)
    expect(
      seqWarnings.filter(
        w =>
          w.includes('empty text') ||
          w.includes('looks like an action') ||
          w.includes('Same-column'),
      ),
    ).toHaveLength(0);
  });

  it('reports sequenceIssueCount for retry decisions', () => {
    const canvas = makeCanvas([
      { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: '' },
      { id: 'p2', type: 'text', x: 1, y: 0, width: 200, height: 70, text: 'Validate input' },
    ]);
    const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
    expect(result.sequenceIssueCount).toBeGreaterThanOrEqual(2);
  });

  // Smoke tests for common short prompts
  describe('short prompt scenarios (structure validation only)', () => {
    const shortPrompts = ['로그인', '결제', '회원가입', '��문', '인증'];

    for (const prompt of shortPrompts) {
      it(`validates "${prompt}" scenario structure`, () => {
        // These test the validation logic, not the LLM output
        // Verify that proper sequence structure passes validation
        const canvas = makeCanvas(
          [
            { id: 'p1', type: 'text', x: 0, y: 0, width: 200, height: 70, text: `${prompt} User` },
            {
              id: 'p2',
              type: 'text',
              x: 1,
              y: 0,
              width: 200,
              height: 70,
              text: `${prompt} Service`,
            },
            { id: 'p3', type: 'text', x: 2, y: 0, width: 200, height: 70, text: 'Database' },
            { id: 'm1', type: 'text', x: 0, y: 1, width: 180, height: 50, text: `${prompt} 요청` },
            { id: 'm2', type: 'text', x: 1, y: 1, width: 180, height: 50, text: `${prompt} 처리` },
          ],
          [{ id: 'e1', fromNode: 'm1', toNode: 'm2', fromSide: 'right', toSide: 'left' }],
        );
        const result = validateAndCleanCanvas(canvas, DiagramType.SEQUENCE);
        // Should pass with no critical semantic warnings
        expect(result.warnings.filter(w => w.includes('empty text'))).toHaveLength(0);
        expect(result.canvas.nodes.length).toBeGreaterThanOrEqual(5);
      });
    }
  });
});
