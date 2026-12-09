import { describe, expect, it } from 'vitest';
import { mergeCanvasVersions } from '../canvasVersionMerge';
const base = { nodes: [{ id: 'n1', text: 'A', x: 0 }, { id: 'n2', text: 'B', x: 1 }], edges: [{ id: 'e1', from: 'n1', to: 'n2' }], name: 'Synthetic' };
const clone = () => JSON.parse(JSON.stringify(base));
describe('three-way canvas merge', () => {
  it('preserves two different-node edits without duplication', () => {
    const l = clone(), r = clone(); l.nodes[0].text = 'local'; r.nodes[1].text = 'remote';
    const m = mergeCanvasVersions(base,l,r);
    expect(m.conflicts).toEqual([]); expect(m.value.nodes.map(n => n.text)).toEqual(['local','remote']);
    expect(m.value.nodes).toHaveLength(2); expect(m.value.edges).toHaveLength(1);
  });
  it('reports same-text conflicts and retains local without modifying either input', () => {
    const l=clone(),r=clone();l.nodes[0].text='mine';r.nodes[0].text='theirs';
    const m=mergeCanvasVersions(base,l,r);
    expect(m.conflicts).toEqual(['/nodes/n1/text']);expect(m.value.nodes[0].text).toBe('mine');
    expect(r.nodes[0].text).toBe('theirs');
  });
  it('merges independent fields on the same node', () => {
    const l=clone(),r=clone();l.nodes[0].text='mine';r.nodes[0].x=50;
    const m=mergeCanvasVersions(base,l,r);expect(m.conflicts).toEqual([]);expect(m.value.nodes[0]).toMatchObject({text:'mine',x:50});
  });
  it('preserves a concurrent addition while applying an unrelated deletion', () => {
    const l=clone(),r=clone();l.nodes.shift();r.nodes.push({id:'n3',text:'C',x:2});
    const m=mergeCanvasVersions(base,l,r);expect(m.conflicts).toEqual([]);expect(m.value.nodes.map(n=>n.id)).toEqual(['n2','n3']);
  });
  it('reports delete-versus-edit and retains the local deletion for explicit choice', () => {
    const l=clone(),r=clone();l.nodes.shift();r.nodes[0].text='remote';
    const m=mergeCanvasVersions(base,l,r);expect(m.conflicts).toContain('/nodes/n1');expect(m.value.nodes.map(n=>n.id)).toEqual(['n2']);
  });
  it('does not duplicate an identical retransmitted addition', () => {
    const l=clone();l.nodes.push({id:'n3',text:'C',x:2});
    const m=mergeCanvasVersions(base,l,clone());expect(m.value.nodes).toHaveLength(3);
    expect(mergeCanvasVersions(base,l,l).value.nodes).toHaveLength(3);
  });
});
