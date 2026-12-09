import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasStore } from '@/store/canvasStore';
import type { CanvasNode } from '@/types';
import { useTextNode } from '../useTextNode';

const card: CanvasNode = {
  id: 'meeting-agenda:session:topic',
  type: 'text',
  position: { x: 0, y: 0 },
  data: { type: 'text', text: '회의 안건', label: '회의 안건', meetingAgenda: { kind: 'topic', tone: 'cyan' } },
};

function AgendaTitle({ onCanvasKeyDown }: { onCanvasKeyDown: () => void }) {
  const node = useCanvasStore(state => state.nodes[0]!);
  const editor = useTextNode(node.id, node.data);
  return (
    <div onKeyDown={onCanvasKeyDown}>
      {editor.isEditing ? (
        <textarea aria-label="안건 편집" ref={editor.textareaRef} value={editor.text}
          onChange={event => editor.setText(event.target.value)} onBlur={editor.handleBlur} onKeyDown={editor.handleKeyDown} />
      ) : <button onDoubleClick={editor.handleDoubleClick}>{node.data.label}</button>}
    </div>
  );
}

describe('editing a canvas agenda title', () => {
  beforeEach(() => useCanvasStore.setState({ nodes: [card], isDirty: false }));
  afterEach(() => {
    cleanup();
    useCanvasStore.setState(useCanvasStore.getInitialState());
  });

  it.each([
    ['when the browser marks a composing key', { isComposing: true, keyCode: 13 }],
    ['when the browser reports key code 229', { isComposing: false, keyCode: 229 }],
  ] as const)('keeps editing while confirming Korean input %s', (_description, composition) => {
    const onCanvasKeyDown = vi.fn();
    render(<AgendaTitle onCanvasKeyDown={onCanvasKeyDown} />);
    fireEvent.doubleClick(screen.getByRole('button', { name: '회의 안건' }));
    const editor = screen.getByRole('textbox', { name: '안건 편집' });
    fireEvent.change(editor, { target: { value: '수정한 회의 안건' } });

    for (const key of ['Enter', 'Escape']) {
      const allowedNativeInput = fireEvent.keyDown(editor, { key, ...composition });
      expect(screen.getByRole('textbox', { name: '안건 편집' })).toHaveValue('수정한 회의 안건');
      expect(allowedNativeInput).toBe(true);
      expect(useCanvasStore.getState().nodes[0]?.data.label).toBe('회의 안건');
    }

    expect(fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 })).toBe(false);
    const saved = screen.getByRole('button', { name: '수정한 회의 안건' });
    expect(saved).toBeVisible();
    fireEvent.doubleClick(saved);
    const reopened = screen.getByRole('textbox', { name: '안건 편집' });
    fireEvent.change(reopened, { target: { value: '취소할 내용' } });
    expect(fireEvent.keyDown(reopened, { key: 'Escape', keyCode: 27 })).toBe(true);
    expect(screen.getByRole('button', { name: '수정한 회의 안건' })).toBeVisible();
    expect(onCanvasKeyDown).not.toHaveBeenCalled();
  });
});
