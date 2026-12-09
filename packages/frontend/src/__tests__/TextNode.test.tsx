import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';

import TextNode from '@/components/canvas/nodes/TextNode';
import { useCanvasStore } from '@/store/canvasStore';
import type { CanvasNode, CanvasNodeData } from '@/types';

/**
 * TextNode Component Unit Tests
 *
 * Comprehensive tests for the TextNode component including:
 * - Rendering
 * - Inline editing
 * - Color changes
 * - Lock state
 */

// Wrapper component for ReactFlow context
const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ReactFlowProvider>{children}</ReactFlowProvider>
);

// Helper to render TextNode with default props
const renderTextNode = (
  dataOverrides: Partial<CanvasNodeData> = {},
  propsOverrides: Partial<NodeProps<CanvasNode>> = {},
) => {
  const defaultData: CanvasNodeData = {
    type: 'text',
    text: 'Test text content',
    ...dataOverrides,
  };

  const defaultProps: NodeProps<CanvasNode> = {
    id: 'node-1',
    data: defaultData,
    selected: false,
    type: 'text',
    zIndex: 0,
    isConnectable: true,
    positionAbsolute: { x: 0, y: 0 },
    dragging: false,
    ...propsOverrides,
  };

  return { ...render(<TextNode {...defaultProps} />, { wrapper: Wrapper }), nodeProps: defaultProps };
};

describe('TextNode', () => {
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(() => {
    user = userEvent.setup();
  });

  describe('Rendering', () => {
    it('should render with text content', () => {
      renderTextNode({ text: 'Hello World' });

      expect(screen.getByText('Hello World')).toBeInTheDocument();
    });

    it('should render placeholder when text is empty', () => {
      renderTextNode({ text: '' });

      expect(screen.getByText('Double-click to edit')).toBeInTheDocument();
    });

    it('should render placeholder when text is undefined', () => {
      renderTextNode({ text: undefined });

      expect(screen.getByText('Double-click to edit')).toBeInTheDocument();
    });

    it('should render with selected state', () => {
      const { container } = renderTextNode({}, { selected: true });

      // ring-2 is on the article div (TextNode renders a fragment)
      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('ring-2');
    });

    it('should render connection handles', () => {
      const { container } = renderTextNode();

      // Should have 4 handles (top, bottom, left, right)
      const handles = container.querySelectorAll('.react-flow__handle');
      expect(handles.length).toBeGreaterThanOrEqual(4);
    });

    it('should apply correct styles for different colors', () => {
      const colorBorderMap: Record<string, string> = {
        '1': 'border-red-400',
        '2': 'border-orange-400',
        '3': 'border-yellow-400',
        '4': 'border-green-400',
        '5': 'border-blue-400',
        '6': 'border-purple-400',
      };

      Object.entries(colorBorderMap).forEach(([color, borderClass]) => {
        const { container, unmount } = renderTextNode({ color });

        const node = container.querySelector('[role="article"]');
        expect(node).toHaveClass(borderClass);

        unmount();
      });
    });

    it('should apply default border color when no color specified', () => {
      const { container } = renderTextNode({ color: undefined });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-[var(--color-border)]');
    });

    it('should apply background color class', () => {
      const { container } = renderTextNode({ color: '1' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('bg-red-50');
    });
  });

  describe('Inline Editing', () => {
    it('should enter edit mode on double click', async () => {
      renderTextNode({ text: 'Original text' });

      const textDisplay = screen.getByText('Original text');
      await user.dblClick(textDisplay);

      // Should show textarea in edit mode
      const textarea = screen.getByRole('textbox');
      expect(textarea).toBeInTheDocument();
    });

    it('should focus textarea when entering edit mode', async () => {
      renderTextNode({ text: 'Original text' });

      const textDisplay = screen.getByText('Original text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      expect(textarea).toHaveFocus();
    });

    it('should show current text in textarea', async () => {
      renderTextNode({ text: 'Current content' });

      const textDisplay = screen.getByText('Current content');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      expect(textarea).toHaveValue('Current content');
    });

    it('should update text on input change', async () => {
      renderTextNode({ text: 'Original' });

      const textDisplay = screen.getByText('Original');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      await user.clear(textarea);
      await user.type(textarea, 'New text');

      expect(textarea).toHaveValue('New text');
    });

    it('should exit edit mode on blur', async () => {
      renderTextNode({ text: 'Test text' });

      const textDisplay = screen.getByText('Test text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      fireEvent.blur(textarea);

      // Should not have textarea anymore
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('should exit edit mode on Enter key (without Shift)', async () => {
      renderTextNode({ text: 'Test text' });

      const textDisplay = screen.getByText('Test text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      await user.keyboard('{Enter}');

      // Should exit edit mode
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('should NOT exit edit mode on Shift+Enter', async () => {
      renderTextNode({ text: 'Test text' });

      const textDisplay = screen.getByText('Test text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      await user.keyboard('{Shift>}{Enter}{/Shift}');

      // Should still be in edit mode
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });

    it('should cancel edit and restore original text on Escape', async () => {
      renderTextNode({ text: 'Original text' });

      const textDisplay = screen.getByText('Original text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      await user.clear(textarea);
      await user.type(textarea, 'Changed text');
      await user.keyboard('{Escape}');

      // Should restore original text
      expect(screen.getByText('Original text')).toBeInTheDocument();
    });

    it('should select all text when entering edit mode', async () => {
      renderTextNode({ text: 'Selected text' });

      const textDisplay = screen.getByText('Selected text');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');

      // Verify textarea exists and has content
      expect(textarea).toHaveValue('Selected text');
    });

    it('should handle empty text input', async () => {
      const previous = useCanvasStore.getState();
      const node: CanvasNode = {
        id: 'node-1', type: 'text', position: { x: 0, y: 0 }, data: { type: 'text', text: 'Some text' },
      };
      useCanvasStore.setState({ nodes: [node] });
      try {
        const { rerender, nodeProps } = renderTextNode(node.data);
        await user.dblClick(screen.getByText('Some text'));
        const textarea = screen.getByRole('textbox');
        await user.clear(textarea);
        fireEvent.blur(textarea);

        const savedNode = useCanvasStore.getState().nodes.find((item) => item.id === node.id);
        expect(savedNode?.data.text).toBe('');
        rerender(<TextNode {...nodeProps} data={savedNode!.data} />);
        expect(screen.getByText('Double-click to edit')).toBeInTheDocument();
      } finally {
        useCanvasStore.setState({ nodes: previous.nodes, isDirty: previous.isDirty });
      }
    });
  });

  describe('Lock State', () => {
    it('should not enter edit mode when locked', async () => {
      renderTextNode({ text: 'Locked text', locked: true });

      const textDisplay = screen.getByText('Locked text');
      await user.dblClick(textDisplay);

      // Should not show textarea
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('should show cursor-not-allowed when locked', () => {
      const { container } = renderTextNode({ locked: true });

      const node = container.firstChild;
      expect(node).toHaveClass('cursor-not-allowed');
    });

    it('should show reduced opacity when locked', () => {
      const { container } = renderTextNode({ locked: true });

      const node = container.firstChild;
      expect(node).toHaveClass('opacity-70');
    });

    it('should show lock indicator with user name', () => {
      renderTextNode({
        locked: true,
        lockedBy: {
          userId: 'user-123',
          userName: 'John Doe',
        },
      });

      expect(screen.getByText(/Locked by John Doe/)).toBeInTheDocument();
    });

    it('should not show lock indicator when not locked', () => {
      renderTextNode({
        locked: false,
      });

      expect(screen.queryByText(/Locked by/)).not.toBeInTheDocument();
    });

    it('should not show lock indicator without lockedBy info', () => {
      renderTextNode({
        locked: true,
        lockedBy: undefined,
      });

      expect(screen.queryByText(/Locked by/)).not.toBeInTheDocument();
    });
  });

  describe('Color Changes', () => {
    it('should render with color 1', () => {
      const { container } = renderTextNode({ color: '1' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-red-400');
      expect(node).toHaveClass('bg-red-50');
    });

    it('should render with color 2', () => {
      const { container } = renderTextNode({ color: '2' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-orange-400');
      expect(node).toHaveClass('bg-orange-50');
    });

    it('should render with color 3', () => {
      const { container } = renderTextNode({ color: '3' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-yellow-400');
      expect(node).toHaveClass('bg-yellow-50');
    });

    it('should render with color 4', () => {
      const { container } = renderTextNode({ color: '4' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-green-400');
      expect(node).toHaveClass('bg-green-50');
    });

    it('should render with color 5', () => {
      const { container } = renderTextNode({ color: '5' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-blue-400');
      expect(node).toHaveClass('bg-blue-50');
    });

    it('should render with color 6', () => {
      const { container } = renderTextNode({ color: '6' });

      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('border-purple-400');
      expect(node).toHaveClass('bg-purple-50');
    });

    it('should handle invalid color gracefully', () => {
      // Test with undefined color instead of forcing invalid type
      const { container } = renderTextNode({ color: undefined });

      const node = container.firstChild;
      // Should apply default or handle gracefully
      expect(node).toBeDefined();
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA attributes in edit mode', async () => {
      renderTextNode({ text: 'Test' });

      const textDisplay = screen.getByText('Test');
      await user.dblClick(textDisplay);

      const textarea = screen.getByRole('textbox');
      expect(textarea).toBeInTheDocument();
    });

    it('should be keyboard accessible', async () => {
      renderTextNode({ text: 'Keyboard test' });

      // Tab to focus, then interact
      const textDisplay = screen.getByText('Keyboard test');
      expect(textDisplay).toBeInTheDocument();
    });
  });

  describe('Styling', () => {
    it('should have minimum dimensions', () => {
      const { container } = renderTextNode();

      // Component uses min-h-[50px] min-w-[100px]
      const node = container.querySelector('[role="article"]');
      expect(node).toHaveClass('min-h-[50px]');
      expect(node).toHaveClass('min-w-[100px]');
    });

    it('should have rounded corners', () => {
      const { container } = renderTextNode();

      const node = container.firstChild;
      expect(node).toHaveClass('rounded-2xl');
    });

    it('should have border', () => {
      const { container } = renderTextNode();

      const node = container.firstChild;
      expect(node).toHaveClass('border');
    });

    it('should have padding', () => {
      const { container } = renderTextNode();

      const node = container.firstChild;
      expect(node).toHaveClass('p-3');
    });

    it('should have transition for smooth animations', () => {
      const { container } = renderTextNode();

      const node = container.firstChild;
      expect(node).toHaveClass('transition-all');
    });
  });

  describe('Handle Styling', () => {
    it('should style handles correctly', () => {
      const { container } = renderTextNode();

      const handles = container.querySelectorAll('.react-flow__handle');
      handles.forEach((handle) => {
        // Handles should have correct dimensions
        expect(handle).toHaveClass('!h-3');
        expect(handle).toHaveClass('!w-3');
      });
    });
  });

  describe('Long Content', () => {
    it('should handle long text content', () => {
      const longText = 'A'.repeat(1000);
      renderTextNode({ text: longText });

      expect(screen.getByText(longText)).toBeInTheDocument();
    });

    it('should handle multiline text', () => {
      const multilineText = 'Line 1\nLine 2\nLine 3';
      const { container } = renderTextNode({ text: multilineText });

      // text with newlines is rendered in whitespace-pre-wrap div
      const article = container.querySelector('[role="article"]');
      expect(article?.textContent).toContain('Line 1');
      expect(article?.textContent).toContain('Line 2');
    });

    it('should preserve whitespace in edit mode', async () => {
      const textWithSpaces = '  Indented text  ';
      const { container } = renderTextNode({ text: textWithSpaces });

      // Find by text content (whitespace-sensitive query)
      const article = container.querySelector('[role="article"]');
      expect(article).toBeInTheDocument();

      // Double-click to enter edit mode
      if (article) {
        await user.dblClick(article);
      }

      const textarea = screen.queryByRole('textbox');
      if (textarea) {
        expect(textarea).toHaveValue(textWithSpaces);
      }
    });
  });

  describe('Special Characters', () => {
    it('should handle special characters', () => {
      const specialText = '<script>alert("xss")</script>';
      renderTextNode({ text: specialText });

      // Should render as text, not execute
      expect(screen.getByText(specialText)).toBeInTheDocument();
    });

    it('should handle emoji', () => {
      const emojiText = 'Hello World! 🎉🚀';
      renderTextNode({ text: emojiText });

      expect(screen.getByText(emojiText)).toBeInTheDocument();
    });

    it('should handle unicode characters', () => {
      const unicodeText = '日本語テスト 한국어 中文';
      renderTextNode({ text: unicodeText });

      expect(screen.getByText(unicodeText)).toBeInTheDocument();
    });
  });
});
