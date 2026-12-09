import { renderCanvasToSvg } from '../svg-renderer';
import { CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';

describe('renderCanvasToSvg', () => {
  it('should render empty canvas with placeholder text', () => {
    const svg = renderCanvasToSvg([], []);
    expect(svg).toContain('Empty Canvas');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="630"');
  });

  it('should render nodes as rectangles', () => {
    const nodes: CanvasNode[] = [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hello', color: '5' },
      { id: 'n2', type: 'sticky', x: 300, y: 200, width: 150, height: 80, text: 'Note' },
    ];
    const svg = renderCanvasToSvg(nodes, []);

    expect(svg).toContain('<rect');
    expect(svg).toContain('Hello');
    expect(svg).toContain('Note');
  });

  it('should render edges between nodes', () => {
    const nodes: CanvasNode[] = [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50 },
      { id: 'n2', type: 'text', x: 200, y: 200, width: 100, height: 50 },
    ];
    const edges: CanvasEdge[] = [{ id: 'e1', fromNode: 'n1', toNode: 'n2', direction: 'forward' }];
    const svg = renderCanvasToSvg(nodes, edges);

    expect(svg).toContain('<line');
    expect(svg).toContain('<polygon'); // arrow
  });

  it('should render dashed edges', () => {
    const nodes: CanvasNode[] = [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50 },
      { id: 'n2', type: 'text', x: 200, y: 0, width: 100, height: 50 },
    ];
    const edges: CanvasEdge[] = [{ id: 'e1', fromNode: 'n1', toNode: 'n2', lineStyle: 'dashed' }];
    const svg = renderCanvasToSvg(nodes, edges);
    expect(svg).toContain('stroke-dasharray');
  });

  it('should render group nodes with dashed border', () => {
    const nodes: CanvasNode[] = [
      { id: 'g1', type: 'group', x: 0, y: 0, width: 400, height: 300, label: 'Group A' },
    ];
    const svg = renderCanvasToSvg(nodes, []);
    expect(svg).toContain('stroke-dasharray="8,4"');
    expect(svg).toContain('Group A');
  });

  it('should skip edges referencing missing nodes', () => {
    const nodes: CanvasNode[] = [{ id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50 }];
    const edges: CanvasEdge[] = [{ id: 'e1', fromNode: 'n1', toNode: 'missing' }];
    const svg = renderCanvasToSvg(nodes, edges);
    // Grid lines exist but no edge lines (opacity="0.6" is edge-specific)
    expect(svg).not.toContain('opacity="0.6"');
  });

  it('should escape HTML in labels', () => {
    const nodes: CanvasNode[] = [
      { id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: '<script>xss</script>' },
    ];
    const svg = renderCanvasToSvg(nodes, []);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
});
