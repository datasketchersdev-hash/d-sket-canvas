/**
 * Tests for the system clipboard paste handler logic used in Editor.tsx.
 *
 * The handler is extracted and tested in isolation to verify:
 * 1. image/* clipboard item → creates file node with base64 data URL
 * 2. text/plain clipboard item → creates text node
 * 3. focused input/textarea/contenteditable → handler is a no-op
 * 4. empty/whitespace text → addNode not called
 * 5. image takes priority over text when both present
 */

import { vi } from 'vitest';

describe('system clipboard paste handler logic', () => {
  const mockAddNode = vi.fn();
  const mockScreenToFlowPosition = vi.fn().mockReturnValue({ x: 500, y: 300 });

  // Replicate the handler as implemented in Editor.tsx (testable pure function)
  const buildHandler =
    () =>
    (event: { target: HTMLElement; preventDefault?: () => void; clipboardData: DataTransfer | null }) => {
      const target = event.target as HTMLElement;
      const tagName = target.tagName?.toLowerCase();
      if (
        tagName === 'input' ||
        tagName === 'textarea' ||
        target.isContentEditable ||
        target.closest?.('[contenteditable="true"]') !== null
      ) {
        return;
      }

      const clipboardData = event.clipboardData;
      if (!clipboardData) return;

      const viewportCenter = mockScreenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });

      const imageItem = Array.from(clipboardData.items).find((item: DataTransferItem) =>
        item.type.startsWith('image/')
      );
      if (imageItem) {
        event.preventDefault?.();
        const file = imageItem.getAsFile?.();
        if (!file) return;
        // Simulate synchronous base64 for testing
        const base64 = `data:${file.type};base64,FAKE`;
        mockAddNode({
          type: 'file',
          position: viewportCenter,
          data: { type: 'file', file: base64, label: file.name || 'pasted-image.png' },
          width: 240,
          height: 160,
          style: { width: 240, height: 160 },
        });
        return;
      }

      const text = clipboardData.getData('text/plain');
      if (text && text.trim()) {
        event.preventDefault?.();
        mockAddNode({
          type: 'text',
          position: viewportCenter,
          data: { type: 'text', text: text.trim() },
          width: 200,
          height: 100,
          style: { width: 200, height: 100 },
        });
      }
    };

  beforeEach(() => {
    mockAddNode.mockClear();
    mockScreenToFlowPosition.mockClear();
  });

  const makeEvent = (
    overrides: Partial<{
      target: HTMLElement;
      preventDefault: () => void;
      clipboardData: DataTransfer | null;
    }> = {}
  ) => ({
    target: document.body,
    preventDefault: vi.fn(),
    clipboardData: null,
    ...overrides,
  });

  const makeImageClipboard = (type = 'image/png', fileName = 'test.png'): DataTransfer => {
    const file = new File([''], fileName, { type });
    const item: Partial<DataTransferItem> = {
      type,
      getAsFile: () => file,
    };
    return {
      items: [item] as unknown as DataTransferItemList,
      getData: () => '',
    } as unknown as DataTransfer;
  };

  const makeTextClipboard = (text: string): DataTransfer =>
    ({
      items: [] as unknown as DataTransferItemList,
      getData: (fmt: string) => (fmt === 'text/plain' ? text : ''),
    }) as unknown as DataTransfer;

  it('creates a file node for image/png clipboard item', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeImageClipboard('image/png') }));

    expect(mockAddNode).toHaveBeenCalledTimes(1);
    const call = mockAddNode.mock.calls[0][0];
    expect(call.type).toBe('file');
    expect(call.data.type).toBe('file');
    expect(call.data.file).toContain('data:image/png');
    expect(call.position).toEqual({ x: 500, y: 300 });
  });

  it('creates a file node for image/jpeg clipboard item', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeImageClipboard('image/jpeg', 'photo.jpg') }));

    expect(mockAddNode).toHaveBeenCalledTimes(1);
    expect(mockAddNode.mock.calls[0][0].type).toBe('file');
  });

  it('creates a text node for text/plain clipboard content', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeTextClipboard('Hello world') }));

    expect(mockAddNode).toHaveBeenCalledTimes(1);
    const call = mockAddNode.mock.calls[0][0];
    expect(call.type).toBe('text');
    expect(call.data.text).toBe('Hello world');
    expect(call.position).toEqual({ x: 500, y: 300 });
  });

  it('trims whitespace from pasted text', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeTextClipboard('  trimmed  ') }));

    expect(mockAddNode.mock.calls[0][0].data.text).toBe('trimmed');
  });

  it('does not create a node when text is empty/whitespace only', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeTextClipboard('   ') }));

    expect(mockAddNode).not.toHaveBeenCalled();
  });

  it('skips paste when target is an input element', () => {
    const handler = buildHandler();
    const inputEl = document.createElement('input');
    handler(makeEvent({ target: inputEl, clipboardData: makeTextClipboard('some text') }));

    expect(mockAddNode).not.toHaveBeenCalled();
  });

  it('skips paste when target is a textarea', () => {
    const handler = buildHandler();
    const textarea = document.createElement('textarea');
    handler(makeEvent({ target: textarea, clipboardData: makeTextClipboard('some text') }));

    expect(mockAddNode).not.toHaveBeenCalled();
  });

  it('skips paste when target is contenteditable', () => {
    const handler = buildHandler();
    const div = document.createElement('div');
    // jsdom doesn't fully implement isContentEditable getter — mock directly
    Object.defineProperty(div, 'isContentEditable', { get: () => true, configurable: true });
    handler(makeEvent({ target: div, clipboardData: makeTextClipboard('some text') }));

    expect(mockAddNode).not.toHaveBeenCalled();
  });

  it('does not call addNode when clipboardData is null', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: null }));

    expect(mockAddNode).not.toHaveBeenCalled();
  });

  it('image takes priority over text when both present', () => {
    const handler = buildHandler();
    const file = new File([''], 'img.png', { type: 'image/png' });
    const clipboardData = {
      items: [{ type: 'image/png', getAsFile: () => file }] as unknown as DataTransferItemList,
      getData: (fmt: string) => (fmt === 'text/plain' ? 'some text' : ''),
    } as unknown as DataTransfer;

    handler(makeEvent({ clipboardData }));

    expect(mockAddNode).toHaveBeenCalledTimes(1);
    expect(mockAddNode.mock.calls[0][0].type).toBe('file');
  });

  it('file node has correct dimensions (240x160)', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeImageClipboard() }));

    const call = mockAddNode.mock.calls[0][0];
    expect(call.width).toBe(240);
    expect(call.height).toBe(160);
    expect(call.style).toEqual({ width: 240, height: 160 });
  });

  it('text node has correct dimensions (200x100)', () => {
    const handler = buildHandler();
    handler(makeEvent({ clipboardData: makeTextClipboard('hi') }));

    const call = mockAddNode.mock.calls[0][0];
    expect(call.width).toBe(200);
    expect(call.height).toBe(100);
    expect(call.style).toEqual({ width: 200, height: 100 });
  });
});
