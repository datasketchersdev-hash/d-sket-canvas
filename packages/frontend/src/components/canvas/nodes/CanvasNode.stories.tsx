import type { Meta, StoryObj } from '@storybook/react';
import { ReactFlowProvider, ReactFlow, Background, type NodeTypes } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import TextNode from './TextNode';
import FileNode from './FileNode';
import LinkNode from './LinkNode';
import GroupNode from './GroupNode';
import type { CanvasNode, CanvasNodeType, CanvasColor } from '@/types';

// Node types for React Flow - defined once
const nodeTypes: NodeTypes = {
  text: TextNode,
  file: FileNode,
  link: LinkNode,
  group: GroupNode,
  // Type assertion needed because our custom nodes have stricter types
} as NodeTypes;

/**
 * Wrapper component for React Flow stories
 */
const ReactFlowWrapper = ({ nodes }: { nodes: CanvasNode[] }) => (
  <ReactFlowProvider>
    <div className="h-[400px] w-full rounded-lg border border-[var(--color-border)] overflow-hidden">
      <ReactFlow
        nodes={nodes}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.5}
        maxZoom={2}
        defaultEdgeOptions={{ animated: true }}
      >
        <Background color="var(--color-border)" gap={16} />
      </ReactFlow>
    </div>
  </ReactFlowProvider>
);

const meta: Meta = {
  title: 'Components/Canvas/CanvasNode',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Canvas nodes are the building blocks of the canvas. Each node type has specific functionality and appearance.',
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// Helper to create node data
const createNodeData = (
  nodeType: CanvasNodeType,
  extras: Record<string, unknown> = {}
) => ({
  type: nodeType,
  ...extras,
});

// ============================================================================
// Text Node Stories
// ============================================================================

export const TextNodeDefault: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 100, y: 100 },
        data: createNodeData('text', {
          text: 'This is a text node. Double-click to edit.',
          label: 'Text Node',
        }),
        style: { width: 200, height: 100 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const TextNodeSelected: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 100, y: 100 },
        data: createNodeData('text', {
          text: 'Selected text node',
          label: 'Text Node',
        }),
        selected: true,
        style: { width: 200, height: 100 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const TextNodeColors: Story = {
  render: () => {
    const colors: CanvasColor[] = ['1', '2', '3', '4', '5', '6'];
    const colorNames = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];

    const nodes: CanvasNode[] = colors.map((color, i) => ({
      id: `color-${color}`,
      type: 'text' as const,
      position: { x: 50 + (i % 3) * 180, y: 50 + Math.floor(i / 3) * 120 },
      data: createNodeData('text', {
        text: `${colorNames[i]} Node`,
        color,
        label: `${colorNames[i]} Text`,
      }),
      style: { width: 150, height: 80 },
    }));

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const TextNodeLocked: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 100, y: 100 },
        data: createNodeData('text', {
          text: 'This node is locked by another user',
          label: 'Locked Node',
          locked: true,
          lockedBy: {
            userId: 'user-1',
            userName: 'John Doe',
          },
        }),
        style: { width: 250, height: 100 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const TextNodeEmpty: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 100, y: 100 },
        data: createNodeData('text', {
          text: '',
          label: 'Empty Text Node',
        }),
        style: { width: 200, height: 100 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

// ============================================================================
// File Node Stories
// ============================================================================

export const FileNodeImage: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'file',
        position: { x: 100, y: 100 },
        data: createNodeData('file', {
          label: 'Image File',
          file: 'design-mockup.png',
        }),
        style: { width: 200, height: 180 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const FileNodeDocument: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'file',
        position: { x: 100, y: 100 },
        data: createNodeData('file', {
          label: 'Document',
          file: 'project-spec.pdf',
        }),
        style: { width: 180, height: 120 },
      },
      {
        id: '2',
        type: 'file',
        position: { x: 320, y: 100 },
        data: createNodeData('file', {
          label: 'Spreadsheet',
          file: 'data-analysis.xlsx',
        }),
        style: { width: 180, height: 120 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

// ============================================================================
// Link Node Stories
// ============================================================================

export const LinkNodeDefault: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'link',
        position: { x: 100, y: 100 },
        data: createNodeData('link', {
          label: 'External Link',
          url: 'https://github.com',
        }),
        style: { width: 280, height: 100 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const LinkNodeWithPreview: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'link',
        position: { x: 100, y: 100 },
        data: createNodeData('link', {
          label: 'Article Link',
          url: 'https://example.com/article',
        }),
        style: { width: 300, height: 200 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

// ============================================================================
// Group Node Stories
// ============================================================================

export const GroupNodeDefault: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: 'group-1',
        type: 'group',
        position: { x: 50, y: 50 },
        data: createNodeData('group', {
          label: 'Feature Group',
          color: '5' as CanvasColor,
        }),
        style: { width: 400, height: 300 },
      },
      {
        id: 'text-1',
        type: 'text',
        position: { x: 70, y: 100 },
        parentId: 'group-1',
        extent: 'parent',
        data: createNodeData('text', {
          text: 'Child Node 1',
          label: 'Child 1',
        }),
        style: { width: 150, height: 80 },
      },
      {
        id: 'text-2',
        type: 'text',
        position: { x: 250, y: 100 },
        parentId: 'group-1',
        extent: 'parent',
        data: createNodeData('text', {
          text: 'Child Node 2',
          label: 'Child 2',
        }),
        style: { width: 150, height: 80 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

export const GroupNodeCollapsed: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: 'group-1',
        type: 'group',
        position: { x: 100, y: 100 },
        data: createNodeData('group', {
          label: 'Collapsed Group',
          color: '4' as CanvasColor,
        }),
        style: { width: 200, height: 60 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

// ============================================================================
// All Node Types
// ============================================================================

export const AllNodeTypes: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: 'text-1',
        type: 'text',
        position: { x: 50, y: 50 },
        data: createNodeData('text', {
          text: 'Text Node',
          label: 'Text',
          color: '1' as CanvasColor,
        }),
        style: { width: 150, height: 80 },
      },
      {
        id: 'file-1',
        type: 'file',
        position: { x: 250, y: 50 },
        data: createNodeData('file', {
          label: 'File Node',
          file: 'document.pdf',
        }),
        style: { width: 150, height: 100 },
      },
      {
        id: 'link-1',
        type: 'link',
        position: { x: 450, y: 50 },
        data: createNodeData('link', {
          label: 'Link Node',
          url: 'https://example.com',
        }),
        style: { width: 180, height: 80 },
      },
      {
        id: 'group-1',
        type: 'group',
        position: { x: 50, y: 200 },
        data: createNodeData('group', {
          label: 'Group Node',
          color: '5' as CanvasColor,
        }),
        style: { width: 300, height: 150 },
      },
    ];

    return <ReactFlowWrapper nodes={nodes} />;
  },
};

// ============================================================================
// Interaction States
// ============================================================================

export const HoverStates: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 50, y: 100 },
        data: createNodeData('text', {
          text: 'Hover over me',
          label: 'Hover Node',
        }),
        style: { width: 150, height: 80 },
      },
      {
        id: '2',
        type: 'text',
        position: { x: 250, y: 100 },
        data: createNodeData('text', {
          text: 'Selected node',
          label: 'Selected Node',
        }),
        selected: true,
        style: { width: 150, height: 80 },
      },
    ];

    return (
      <div className="space-y-4">
        <p className="text-sm text-[var(--color-text-secondary)]">
          Hover over nodes to see connection handles appear. Click to select.
        </p>
        <ReactFlowWrapper nodes={nodes} />
      </div>
    );
  },
};

// ============================================================================
// Resizing Demo
// ============================================================================

export const ResizingHandles: Story = {
  render: () => {
    const nodes: CanvasNode[] = [
      {
        id: '1',
        type: 'text',
        position: { x: 100, y: 100 },
        data: createNodeData('text', {
          text: 'Click to select, then drag corners to resize',
          label: 'Resizable Node',
        }),
        selected: true,
        style: { width: 250, height: 120 },
      },
    ];

    return (
      <div className="space-y-4">
        <p className="text-sm text-[var(--color-text-secondary)]">
          Selected nodes show resize handles at corners and edges.
        </p>
        <ReactFlowWrapper nodes={nodes} />
      </div>
    );
  },
};
