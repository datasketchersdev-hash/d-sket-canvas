import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent } from '@storybook/test';

import { ShareDialog } from './ShareDialog';

const meta: Meta<typeof ShareDialog> = {
  title: 'Components/Sharing/ShareDialog',
  component: ShareDialog,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A modal dialog for sharing canvases with users, teams, and via links. Supports permission management and share link creation.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    canvasId: { control: 'text' },
    canvasName: { control: 'text' },
    isOpen: { control: 'boolean' },
    currentUserRole: {
      control: 'select',
      options: ['owner', 'editor', 'viewer'],
    },
    onClose: { action: 'close' },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Default State (Open)
// ============================================================================

export const Default: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Project Overview',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
};

// ============================================================================
// Empty Permissions
// ============================================================================

export const EmptyPermissions: Story = {
  args: {
    canvasId: 'canvas-new',
    canvasName: 'New Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story:
          'When a canvas has no shared permissions yet, shows an empty state with invite prompt.',
      },
    },
  },
};

// ============================================================================
// With Existing Permissions
// ============================================================================

export const WithPermissions: Story = {
  args: {
    canvasId: 'canvas-shared',
    canvasName: 'Shared Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story:
          'Shows a list of users who have access to the canvas with their roles.',
      },
    },
  },
};

// ============================================================================
// Share Link Created
// ============================================================================

export const ShareLinkCreated: Story = {
  args: {
    canvasId: 'canvas-linked',
    canvasName: 'Linked Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story:
          'When a share link is created, shows the link with options to copy and manage.',
      },
    },
  },
};

// ============================================================================
// Team Sharing
// ============================================================================

export const TeamSharing: Story = {
  args: {
    canvasId: 'canvas-team',
    canvasName: 'Team Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'The Teams tab allows sharing with entire teams at once.',
      },
    },
  },
};

// ============================================================================
// Viewer Role (Limited Actions)
// ============================================================================

export const ViewerRole: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Shared with me',
    isOpen: true,
    currentUserRole: 'viewer',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'Viewers can see who has access but cannot modify permissions.',
      },
    },
  },
};

// ============================================================================
// Editor Role
// ============================================================================

export const EditorRole: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Team Project',
    isOpen: true,
    currentUserRole: 'editor',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'Editors can view sharing settings but cannot manage them.',
      },
    },
  },
};

// ============================================================================
// Loading State
// ============================================================================

export const Loading: Story = {
  args: {
    canvasId: 'canvas-loading',
    canvasName: 'Loading Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'Shows a loading spinner while fetching permissions data.',
      },
    },
  },
};

// ============================================================================
// Mobile View
// ============================================================================

export const MobileView: Story = {
  args: {
    canvasId: 'canvas-mobile',
    canvasName: 'Mobile Canvas',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    viewport: {
      defaultViewport: 'mobile',
    },
    docs: {
      description: {
        story: 'The dialog is responsive and works well on mobile devices.',
      },
    },
  },
};

// ============================================================================
// Closed State
// ============================================================================

export const Closed: Story = {
  args: {
    canvasId: 'canvas-1',
    canvasName: 'Closed Dialog',
    isOpen: false,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'The dialog when closed (not visible).',
      },
    },
  },
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const TabNavigation: Story = {
  args: {
    canvasId: 'canvas-tabs',
    canvasName: 'Tab Test',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  play: async () => {
    // Dialog content is in a portal, so we need to query the document
    const dialog = within(document.body);

    // Wait for dialog to be visible
    await dialog.findByText('Share "Tab Test"');

    // Click on Link tab
    const linkTab = await dialog.findByRole('tab', { name: /link/i });
    await userEvent.click(linkTab);

    // Click on Teams tab
    const teamsTab = await dialog.findByRole('tab', { name: /teams/i });
    await userEvent.click(teamsTab);

    // Click back to People tab
    const peopleTab = await dialog.findByRole('tab', { name: /people/i });
    await userEvent.click(peopleTab);
  },
};

export const InvitePeople: Story = {
  args: {
    canvasId: 'canvas-invite',
    canvasName: 'Invite Test',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  play: async () => {
    const dialog = within(document.body);

    // Wait for dialog
    await dialog.findByText('Share "Invite Test"');

    // Find email input and type
    const emailInput = await dialog.findByPlaceholderText(/email/i);
    await userEvent.type(emailInput, 'colleague@example.com');
  },
};

export const CopyLink: Story = {
  args: {
    canvasId: 'canvas-copy',
    canvasName: 'Copy Link Test',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'Click the copy button to copy the share link to clipboard.',
      },
    },
  },
};

// ============================================================================
// Complex Permissions
// ============================================================================

export const ComplexPermissions: Story = {
  args: {
    canvasId: 'canvas-complex',
    canvasName: 'Complex Permissions',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
  parameters: {
    docs: {
      description: {
        story: 'A canvas with many users, teams, and multiple share links.',
      },
    },
  },
};

// ============================================================================
// Long Canvas Name
// ============================================================================

export const LongCanvasName: Story = {
  args: {
    canvasId: 'canvas-long',
    canvasName:
      'This is a very long canvas name that should be truncated or wrapped appropriately in the dialog header',
    isOpen: true,
    currentUserRole: 'owner',
    onClose: () => console.log('Close'),
  },
};
