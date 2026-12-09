/**
 * MarkdownNode — enhanced markdown editor tests
 *
 * Covers:
 *   1. Syntax-highlighted code blocks (hljs class applied)
 *   2. Interactive GFM task-list checkboxes
 *   3. Table rendering with overflow wrapper
 *   4. External / internal link rendering
 *   5. unsafe link (javascript:) blocked
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import type { CanvasNode, CanvasNodeData } from '@/types';

// ── Mocks ───────────────────────────────────────────────────────────────────

vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: vi.fn(() => ({
    updateNode: mockUpdateNode,
  })),
  useCanvasActions: vi.fn(() => ({ updateNode: mockUpdateNode })),
  useCanvasSelection: vi.fn(() => ({ selectedNodeIds: [] })),
}));

vi.mock('@/hooks/useTouchDoubleTap', () => ({
  useTouchDoubleTap: (cb: () => void) => cb,
}));

vi.mock('@/components/collaboration/NodeEditingBadge', () => ({
  NodeEditingBadge: () => null,
}));

vi.mock('@/components/canvas/nodes/BaseNodeHandles', () => ({
  BaseNodeHandles: () => null,
}));

// MarkdownNode가 isEditing 시 lazy(TipTapEditor)를 렌더 → jsdom 환경에서 비동기
// chunk 로드 + Suspense fallback으로 textarea가 즉시 노출되지 않으므로 stub로 단순화.
// MarkdownNode.tsx가 import('./TipTapEditor')로 상대 경로 사용 → 동일 path 명시.
vi.mock('../TipTapEditor', () => ({
  default: ({ content, onChange }: { content: string; onChange: (v: string) => void }) => (
    <textarea defaultValue={content} onChange={(e) => onChange(e.target.value)} />
  ),
}));

// rehype-highlight adds hljs classes in the real DOM — we let the real plugin
// run here since jsdom can run it. If it causes trouble we can mock it.
// (No mock needed — rehype-highlight works in jsdom with highlight.js)

const mockUpdateNode = vi.fn();

// ── Helpers ─────────────────────────────────────────────────────────────────

import MarkdownNode from '../MarkdownNode';

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ReactFlowProvider>{children}</ReactFlowProvider>
);

function buildProps(
  content: string,
  overrides: Partial<CanvasNodeData> = {}
): NodeProps<CanvasNode> {
  const data: CanvasNodeData = {
    type: 'markdown',
    content,
    ...overrides,
  };
  return {
    id: 'md-1',
    data,
    selected: false,
    type: 'markdown',
    zIndex: 0,
    isConnectable: true,
    positionAbsolute: { x: 0, y: 0 },
    dragging: false,
  };
}

function renderNode(content: string, overrides: Partial<CanvasNodeData> = {}) {
  return render(<MarkdownNode {...buildProps(content, overrides)} />, {
    wrapper: Wrapper,
  });
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('MarkdownNode — syntax highlighting', () => {
  it('applies hljs class to fenced code block', async () => {
    const md = '```javascript\nconst x = 1;\n```';
    const { container } = renderNode(md);
    const code = container.querySelector('code.hljs');
    expect(code).not.toBeNull();
  });

  it('renders code block without crashing for unknown language', () => {
    const md = '```unknownlang\nhello\n```';
    expect(() => renderNode(md)).not.toThrow();
  });

  it('renders inline code without hljs (no fenced block)', () => {
    const { container } = renderNode('Use `const` here.');
    const inlineCode = container.querySelector('code');
    // Inline code should not have hljs class
    expect(inlineCode).not.toBeNull();
    expect(inlineCode?.classList.contains('hljs')).toBe(false);
  });
});

describe('MarkdownNode — interactive checkboxes', () => {
  beforeEach(() => {
    mockUpdateNode.mockClear();
  });

  it('renders unchecked and checked task items', () => {
    const md = '- [ ] Todo\n- [x] Done';
    renderNode(md);
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).not.toBeChecked();
    expect(checkboxes[1]).toBeChecked();
  });

  it('checkboxes are NOT disabled (interactive)', () => {
    renderNode('- [ ] Task');
    const cb = screen.getByRole('checkbox');
    expect(cb).not.toBeDisabled();
  });

  it('toggles unchecked → checked and calls updateNode', () => {
    const md = '- [ ] Task A\n- [x] Task B';
    renderNode(md);
    const [firstCb] = screen.getAllByRole('checkbox');
    fireEvent.click(firstCb);

    expect(mockUpdateNode).toHaveBeenCalledOnce();
    const [, patch] = mockUpdateNode.mock.calls[0];
    expect(patch.data.content).toMatch(/\[x\] Task A/);
    expect(patch.data.content).toMatch(/\[x\] Task B/);
  });

  it('toggles checked → unchecked', () => {
    const md = '- [x] Done';
    renderNode(md);
    const cb = screen.getByRole('checkbox');
    fireEvent.click(cb);

    const [, patch] = mockUpdateNode.mock.calls[0];
    expect(patch.data.content).toMatch(/\[ \] Done/);
  });

  it('toggles only the clicked checkbox when multiple exist', () => {
    const md = '- [ ] First\n- [ ] Second\n- [ ] Third';
    renderNode(md);
    const checkboxes = screen.getAllByRole('checkbox');

    // Click the second checkbox
    fireEvent.click(checkboxes[1]);

    const [, patch] = mockUpdateNode.mock.calls[0];
    const lines = patch.data.content.split('\n');
    expect(lines[0]).toMatch(/\[ \] First/);
    expect(lines[1]).toMatch(/\[x\] Second/);
    expect(lines[2]).toMatch(/\[ \] Third/);
  });
});

describe('MarkdownNode — table rendering', () => {
  it('renders a GFM table', () => {
    const md = '| Name | Age |\n|------|-----|\n| Alice | 30 |';
    renderNode(md);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('Name')).toBeTruthy();
    expect(screen.getByText('Alice')).toBeTruthy();
  });

  it('wraps table in an overflow-x-auto container', () => {
    const md = '| A | B |\n|---|---|\n| 1 | 2 |';
    const { container } = renderNode(md);
    const wrapper = container.querySelector('.overflow-x-auto');
    expect(wrapper).not.toBeNull();
    const table = wrapper?.querySelector('table');
    expect(table).not.toBeNull();
  });
});

describe('MarkdownNode — link rendering', () => {
  it('renders external https link with target=_blank and noopener', () => {
    const { container } = renderNode('Visit [Google](https://google.com)');
    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('https://google.com');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders internal relative link without target=_blank', () => {
    const { container } = renderNode('Go to [Home](/home)');
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/home');
    expect(link?.getAttribute('target')).toBeNull();
  });

  it('blocks javascript: href (renders as span, not anchor)', () => {
    const { container } = renderNode('[Click](javascript:alert(1))');
    const link = container.querySelector('a');
    expect(link).toBeNull();
    // The rendered output wraps the text in a <span> inside the markdown area
    const mdArea = container.querySelector('[data-testid="markdown-rendered"]')!;
    expect(mdArea.textContent).toContain('Click');
  });

  it('auto-detects bare URLs via remark-gfm', () => {
    const { container } = renderNode('See https://example.com for details');
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.com');
  });
});

describe('MarkdownNode — edit mode', () => {
  it('shows placeholder when content is empty', () => {
    renderNode('');
    expect(screen.getByText('Double-click to edit markdown')).toBeTruthy();
  });

  it('enters edit mode on double-click', async () => {
    const { container, findByRole } = renderNode('# Hello');
    const node = container.querySelector('[role="article"]')!;
    fireEvent.doubleClick(node);
    // TipTapEditor는 React.lazy → Suspense fallback 후 mount.
    // mock은 textarea 직접 반환하므로 findByRole로 비동기 노출 대기.
    const textarea = await findByRole('textbox');
    expect(textarea).not.toBeNull();
  });

  it('does NOT enter edit mode when locked', () => {
    const { container } = renderNode('# Hello', {
      locked: true,
      lockedBy: { userId: 'u1', userName: 'Alice', color: '#f00' },
    });
    const node = container.querySelector('[role="article"]')!;
    fireEvent.doubleClick(node);
    expect(container.querySelector('textarea')).toBeNull();
  });
});
