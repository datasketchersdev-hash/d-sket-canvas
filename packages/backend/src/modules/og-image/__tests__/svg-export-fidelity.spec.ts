import { renderCanvasToSvg } from '../svg-renderer';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
const node = (id: string, y: number, text = id): CanvasNode =>
  ({ id, type: 'text', x: 0, y, width: 160, height: 100, text });
const options = { mode: 'export' as const, width: 400, height: 400, background: '#ffffff' };
describe('Export retains diagram meaning', () => {
  it('wraps a long label without replacing source text with an ellipsis', () => {
    const label = 'Alex: Request written instructions without truncation';
    const svg = renderCanvasToSvg([node('n1', 0, label)], [], options);
    const visibleLines = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m => m[1]);
    expect(visibleLines.length).toBeGreaterThan(1);
    expect(visibleLines.join(' ')).toBe(label);
    expect(svg).not.toContain('…');
    expect(svg).toContain('<title>' + label + '</title>');
  });
  it('retains Yes and No relationship labels and uses a decision diamond', () => {
    const nodes = [node('n1',0,'Review'), { ...node('n2',150,'All steps clear?'), type: 'flowchart-decision' as const }, node('n3',300,'Complete')];
    const edges: CanvasEdge[] = [
      { id:'e1',fromNode:'n1',toNode:'n2',label:'No' },
      { id:'e2',fromNode:'n2',toNode:'n3',label:'Yes' },
    ];
    const svg = renderCanvasToSvg(nodes, edges, options);
    expect(svg).toContain('>Yes</text>');
    expect(svg).toContain('>No</text>');
    const polygons = [...svg.matchAll(/<polygon points="([^"]+)"/g)].map(m => m[1]!.split(' '));
    expect(polygons.some(points => points.length === 4)).toBe(true);
  });
  it('terminates a vertical arrow on node boundaries rather than through its text', () => {
    const svg = renderCanvasToSvg([node('n1',0),node('n2',200)], [{id:'e',fromNode:'n1',toNode:'n2'}], options);
    const boxes = [...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
    const edge = svg.match(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/)!;
    expect(Number(edge[2])).toBeCloseTo(Number(boxes[0]![2]) + Number(boxes[0]![4]));
    expect(Number(edge[4])).toBeCloseTo(Number(boxes[1]![2]));
  });
  it('honors a light export background and escapes untrusted label markup', () => {
    const svg = renderCanvasToSvg([node('n1',0,'<script>unsafe</script>')], [], options);
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#1f2937"');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
});
