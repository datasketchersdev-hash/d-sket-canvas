import type { Meta, StoryObj } from '@storybook/react';
import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import CanvasToolbar from './CanvasToolbar';
import type { Participant } from '@/types';

// Mock the stores for Storybook
const mockParticipants: Participant[] = [
  {
    id: 'user-1',
    name: 'Alice Kim',
    email: 'alice@example.com',
    avatarUrl: 'https://i.pravatar.cc/100?u=alice',
    color: '#EF4444',
    isOnline: true,
    joinedAt: new Date(),
    lastActiveAt: new Date(),
  },
  {
    id: 'user-2',
    name: 'Bob Lee',
    email: 'bob@example.com',
    avatarUrl: 'https://i.pravatar.cc/100?u=bob',
    color: '#3B82F6',
    isOnline: true,
    joinedAt: new Date(),
    lastActiveAt: new Date(),
  },
  {
    id: 'user-3',
    name: 'Charlie Park',
    email: 'charlie@example.com',
    avatarUrl: 'https://i.pravatar.cc/100?u=charlie',
    color: '#22C55E',
    isOnline: true,
    joinedAt: new Date(),
    lastActiveAt: new Date(),
  },
];

/**
 * Wrapper with React Flow Provider
 */
const ToolbarWrapper = ({ children }: { children: React.ReactNode }) => (
  <ReactFlowProvider>
    <div className="relative h-20 w-full border border-[var(--color-border)] rounded-lg overflow-hidden">
      {children}
    </div>
  </ReactFlowProvider>
);

const meta: Meta<typeof CanvasToolbar> = {
  title: 'Components/Canvas/CanvasToolbar',
  component: CanvasToolbar,
  decorators: [
    (Story) => (
      <ToolbarWrapper>
        <Story />
      </ToolbarWrapper>
    ),
  ],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The main toolbar for the canvas editor. Contains navigation, history controls, zoom controls, and action buttons.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    onSave: { action: 'save' },
    onShare: { action: 'share' },
    onSettings: { action: 'settings' },
    onExport: { action: 'export' },
    onImport: { action: 'import' },
    onAIGenerate: { action: 'ai-generate' },
    onHistoryOpen: { action: 'history-open' },
    onParticipantClick: { action: 'participant-click' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Default State
// ============================================================================

export const Default: Story = {
  args: {
    onSave: () => console.log('Save clicked'),
    onShare: () => console.log('Share clicked'),
    onSettings: () => console.log('Settings clicked'),
    onExport: () => console.log('Export clicked'),
    onImport: () => console.log('Import clicked'),
    onAIGenerate: () => console.log('AI Generate clicked'),
    onHistoryOpen: () => console.log('History clicked'),
    participants: [],
  },
};

// ============================================================================
// With Participants
// ============================================================================

export const WithParticipants: Story = {
  args: {
    ...Default.args,
    participants: mockParticipants,
  },
};

export const ManyParticipants: Story = {
  args: {
    ...Default.args,
    participants: [
      ...mockParticipants,
      {
        id: 'user-4',
        name: 'Diana Choi',
        email: 'diana@example.com',
        avatarUrl: 'https://i.pravatar.cc/100?u=diana',
        color: '#A855F7',
        isOnline: true,
        joinedAt: new Date(),
        lastActiveAt: new Date(),
      },
      {
        id: 'user-5',
        name: 'Edward Yoon',
        email: 'edward@example.com',
        avatarUrl: 'https://i.pravatar.cc/100?u=edward',
        color: '#F59E0B',
        isOnline: true,
        joinedAt: new Date(),
        lastActiveAt: new Date(),
      },
    ],
  },
};

// ============================================================================
// Saving State
// ============================================================================

export const Saving: Story = {
  render: () => (
    <ToolbarWrapper>
      <CanvasToolbar
        canvasId="story-canvas-id"
        onSave={() => console.log('Save')}
        onShare={() => console.log('Share')}
        onAIGenerate={() => console.log('AI Generate')}
        participants={[]}
      />
    </ToolbarWrapper>
  ),
  parameters: {
    docs: {
      description: {
        story: 'The save button shows a loading spinner when saving is in progress.',
      },
    },
  },
};

// ============================================================================
// Minimal Configuration
// ============================================================================

export const MinimalControls: Story = {
  args: {
    onSave: () => console.log('Save clicked'),
    onAIGenerate: () => console.log('AI Generate clicked'),
    participants: [],
    // No share, settings, export, import, history
  },
};

// ============================================================================
// Without AI Button
// ============================================================================

export const WithoutAI: Story = {
  args: {
    onSave: () => console.log('Save clicked'),
    onShare: () => console.log('Share clicked'),
    onSettings: () => console.log('Settings clicked'),
    onExport: () => console.log('Export clicked'),
    onImport: () => console.log('Import clicked'),
    onHistoryOpen: () => console.log('History clicked'),
    participants: [],
    // No onAIGenerate
  },
};

// ============================================================================
// Responsive Modes
// ============================================================================

export const ResponsiveMobile: Story = {
  args: {
    ...Default.args,
    participants: mockParticipants.slice(0, 2),
  },
  parameters: {
    viewport: {
      defaultViewport: 'mobile',
    },
    docs: {
      description: {
        story: 'On smaller screens, the toolbar adapts to show essential controls.',
      },
    },
  },
};

export const ResponsiveTablet: Story = {
  args: {
    ...Default.args,
    participants: mockParticipants,
  },
  parameters: {
    viewport: {
      defaultViewport: 'tablet',
    },
  },
};

// ============================================================================
// Full Width Demo
// ============================================================================

export const FullWidth: Story = {
  decorators: [
    (Story) => (
      <ReactFlowProvider>
        <div className="relative w-full border border-[var(--color-border)] rounded-lg overflow-hidden">
          <Story />
          {/* Simulated canvas area */}
          <div className="h-96 bg-[var(--color-background)] flex items-center justify-center">
            <p className="text-[var(--color-text-tertiary)]">Canvas Area</p>
          </div>
        </div>
      </ReactFlowProvider>
    ),
  ],
  args: {
    ...Default.args,
    participants: mockParticipants,
  },
};

// ============================================================================
// Interactive Demo
// ============================================================================

export const InteractiveDemo: Story = {
  decorators: [
    (Story) => (
      <div className="space-y-4">
        <div className="p-4 bg-[var(--color-surface)] rounded-lg border border-[var(--color-border)]">
          <p className="text-sm text-[var(--color-text-secondary)]">
            Click on the toolbar buttons to trigger actions. Check the Actions
            panel to see the events.
          </p>
        </div>
        <ToolbarWrapper>
          <Story />
        </ToolbarWrapper>
      </div>
    ),
  ],
  args: {
    ...Default.args,
    participants: mockParticipants,
  },
};
