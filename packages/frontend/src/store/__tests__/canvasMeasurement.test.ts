import { beforeEach, describe, expect, it } from 'vitest';
import { useCanvasStore } from '../canvasStore';

describe('measured dimensions and saved state', () => {
  beforeEach(() => {
    useCanvasStore.getState().clearCanvas();
    useCanvasStore.getState().setCanvas('saved', 'Synthetic', [
      { id: 'n1', type: 'text', position: { x: 0, y: 0 }, data: { type: 'text', text: 'Saved text' }, style: { width: 260, height: 80 } },
    ], [], { x: 0, y: 0, zoom: 1 }, {});
  });
  it('does not mark a loaded diagram unsaved when React Flow measures its nodes', () => {
    useCanvasStore.getState().onNodesChange([{ id: 'n1', type: 'dimensions', dimensions: { width: 260, height: 80 } }]);
    expect(useCanvasStore.getState().isDirty).toBe(false);
    expect(useCanvasStore.getState().nodes[0].measured).toEqual({ width: 260, height: 80 });
  });
  it('does not mark automatic overflow height sizing dirty or stamp a user edit', () => {
    useCanvasStore.getState().updateNode('n1', { style: { height: 120 } }, { source: 'measurement' });
    expect(useCanvasStore.getState().isDirty).toBe(false);
    expect(useCanvasStore.getState().nodes[0].style).toEqual({ width: 260, height: 120 });
    expect(useCanvasStore.getState().nodes[0].data._editedAt).toBeUndefined();
  });
  it('measurement cannot clear a real text edit or bypass dirty tracking for data', () => {
    useCanvasStore.getState().updateNode('n1', { data: { type: 'text', text: 'Edited' } });
    useCanvasStore.getState().updateNode('n1', { style: { height: 120 } }, { source: 'measurement' });
    expect(useCanvasStore.getState().isDirty).toBe(true);
    useCanvasStore.getState().setDirty(false);
    useCanvasStore.getState().updateNode('n1', { data: { type: 'text', text: 'Changed' } }, { source: 'measurement' });
    expect(useCanvasStore.getState().isDirty).toBe(true);
  });
  it('keeps an actual user resize unsaved until persistence succeeds', () => {
    useCanvasStore.getState().onNodesChange([{ id: 'n1', type: 'dimensions', dimensions: { width: 300, height: 100 }, resizing: true }]);
    expect(useCanvasStore.getState().isDirty).toBe(true);
  });
  it('does not clear a real text edit when a measurement event follows it', () => {
    useCanvasStore.getState().updateNode('n1', { data: { type: 'text', text: 'Changed text' } });
    useCanvasStore.getState().onNodesChange([{ id: 'n1', type: 'dimensions', dimensions: { width: 260, height: 80 } }]);
    expect(useCanvasStore.getState().isDirty).toBe(true);
    expect(useCanvasStore.getState().nodes[0].data.text).toBe('Changed text');
  });
});
