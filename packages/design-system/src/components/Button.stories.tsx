import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent, expect } from '@storybook/test';
import { Download, Sparkles, Send, Trash2, Settings, Plus, Heart } from 'lucide-react';

import { Button } from './Button';

const meta: Meta<typeof Button> = {
  title: 'Components/UI/Button',
  component: Button,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A versatile button component with multiple variants, sizes, and states. Supports loading state and icon integration.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['primary', 'secondary', 'accent', 'outline', 'ghost', 'destructive', 'link', 'ai'],
      description: 'Visual style of the button',
    },
    size: {
      control: 'select',
      options: ['xs', 'sm', 'md', 'lg', 'xl', 'icon', 'icon-sm', 'icon-lg'],
      description: 'Size of the button',
    },
    isLoading: {
      control: 'boolean',
      description: 'Shows a loading spinner and disables the button',
    },
    disabled: {
      control: 'boolean',
      description: 'Disables the button',
    },
    asChild: {
      control: 'boolean',
      description: 'Render as child component using Radix Slot',
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Basic Variants
// ============================================================================

export const Primary: Story = {
  args: {
    children: 'Primary Button',
    variant: 'primary',
    size: 'md',
  },
};

export const Secondary: Story = {
  args: {
    children: 'Secondary Button',
    variant: 'secondary',
    size: 'md',
  },
};

export const Accent: Story = {
  args: {
    children: 'Accent Button',
    variant: 'accent',
    size: 'md',
  },
};

export const Outline: Story = {
  args: {
    children: 'Outline Button',
    variant: 'outline',
    size: 'md',
  },
};

export const Ghost: Story = {
  args: {
    children: 'Ghost Button',
    variant: 'ghost',
    size: 'md',
  },
};

export const Destructive: Story = {
  args: {
    children: 'Destructive Button',
    variant: 'destructive',
    size: 'md',
  },
};

export const Link: Story = {
  args: {
    children: 'Link Button',
    variant: 'link',
    size: 'md',
  },
};

export const AI: Story = {
  args: {
    children: 'AI Generate',
    variant: 'ai',
    size: 'md',
  },
  render: (args) => (
    <Button {...args}>
      <Sparkles className="h-4 w-4" />
      AI Generate
    </Button>
  ),
};

// ============================================================================
// All Variants Showcase
// ============================================================================

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="accent">Accent</Button>
      <Button variant="outline">Outline</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="destructive">Destructive</Button>
      <Button variant="link">Link</Button>
      <Button variant="ai">
        <Sparkles className="h-4 w-4" />
        AI
      </Button>
    </div>
  ),
};

// ============================================================================
// Sizes
// ============================================================================

export const SizeXS: Story = {
  args: {
    children: 'Extra Small',
    size: 'xs',
  },
};

export const SizeSM: Story = {
  args: {
    children: 'Small',
    size: 'sm',
  },
};

export const SizeMD: Story = {
  args: {
    children: 'Medium',
    size: 'md',
  },
};

export const SizeLG: Story = {
  args: {
    children: 'Large',
    size: 'lg',
  },
};

export const SizeXL: Story = {
  args: {
    children: 'Extra Large',
    size: 'xl',
  },
};

export const AllSizes: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Button size="xs">Extra Small</Button>
      <Button size="sm">Small</Button>
      <Button size="md">Medium</Button>
      <Button size="lg">Large</Button>
      <Button size="xl">Extra Large</Button>
    </div>
  ),
};

// ============================================================================
// Icon Buttons
// ============================================================================

export const IconButton: Story = {
  args: {
    size: 'icon',
    'aria-label': 'Settings',
  },
  render: (args) => (
    <Button {...args}>
      <Settings className="h-5 w-5" />
    </Button>
  ),
};

export const IconButtonSm: Story = {
  args: {
    size: 'icon-sm',
    variant: 'ghost',
    'aria-label': 'Add',
  },
  render: (args) => (
    <Button {...args}>
      <Plus className="h-4 w-4" />
    </Button>
  ),
};

export const IconButtonLg: Story = {
  args: {
    size: 'icon-lg',
    variant: 'outline',
    'aria-label': 'Delete',
  },
  render: (args) => (
    <Button {...args}>
      <Trash2 className="h-6 w-6" />
    </Button>
  ),
};

export const AllIconSizes: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Button size="icon-sm" variant="ghost" aria-label="Small icon">
        <Heart className="h-4 w-4" />
      </Button>
      <Button size="icon" variant="outline" aria-label="Medium icon">
        <Heart className="h-5 w-5" />
      </Button>
      <Button size="icon-lg" variant="primary" aria-label="Large icon">
        <Heart className="h-6 w-6" />
      </Button>
    </div>
  ),
};

// ============================================================================
// With Icons
// ============================================================================

export const WithLeftIcon: Story = {
  args: {
    children: 'Download',
    variant: 'primary',
  },
  render: (args) => (
    <Button {...args}>
      <Download className="h-4 w-4" />
      Download
    </Button>
  ),
};

export const WithRightIcon: Story = {
  args: {
    children: 'Send',
    variant: 'primary',
  },
  render: (args) => (
    <Button {...args}>
      Send
      <Send className="h-4 w-4" />
    </Button>
  ),
};

// ============================================================================
// States
// ============================================================================

export const Loading: Story = {
  args: {
    children: 'Save Changes',
    isLoading: true,
    variant: 'primary',
  },
};

export const LoadingAllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Button variant="primary" isLoading>Primary</Button>
      <Button variant="secondary" isLoading>Secondary</Button>
      <Button variant="accent" isLoading>Accent</Button>
      <Button variant="outline" isLoading>Outline</Button>
      <Button variant="ghost" isLoading>Ghost</Button>
      <Button variant="destructive" isLoading>Destructive</Button>
    </div>
  ),
};

export const Disabled: Story = {
  args: {
    children: 'Disabled Button',
    disabled: true,
    variant: 'primary',
  },
};

export const DisabledAllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Button variant="primary" disabled>Primary</Button>
      <Button variant="secondary" disabled>Secondary</Button>
      <Button variant="accent" disabled>Accent</Button>
      <Button variant="outline" disabled>Outline</Button>
      <Button variant="ghost" disabled>Ghost</Button>
      <Button variant="destructive" disabled>Destructive</Button>
    </div>
  ),
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const ClickInteraction: Story = {
  args: {
    children: 'Click Me',
    variant: 'primary',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: /click me/i });

    // Button should be visible and enabled
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();

    // Click the button
    await userEvent.click(button);
  },
};

export const KeyboardNavigation: Story = {
  args: {
    children: 'Keyboard Test',
    variant: 'primary',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: /keyboard test/i });

    // Focus the button
    await userEvent.tab();

    // Button should receive focus
    await expect(button).toHaveFocus();

    // Press Enter to activate
    await userEvent.keyboard('{Enter}');

    // Press Space to activate
    await userEvent.keyboard(' ');
  },
};

export const LoadingStateInteraction: Story = {
  args: {
    children: 'Submit',
    isLoading: true,
    variant: 'primary',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button');

    // Loading button should be disabled
    await expect(button).toBeDisabled();

    // Should show loading text
    await expect(canvas.getByText(/loading/i)).toBeVisible();
  },
};

// ============================================================================
// Real-World Examples
// ============================================================================

export const FormButtons: Story = {
  render: () => (
    <div className="flex gap-3">
      <Button variant="ghost">Cancel</Button>
      <Button variant="primary">Save Changes</Button>
    </div>
  ),
};

export const DeleteConfirmation: Story = {
  render: () => (
    <div className="flex gap-3">
      <Button variant="outline">Cancel</Button>
      <Button variant="destructive">
        <Trash2 className="h-4 w-4" />
        Delete
      </Button>
    </div>
  ),
};

export const AIFeature: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <Button variant="ai" size="lg">
        <Sparkles className="h-5 w-5" />
        Generate with AI
      </Button>
      <p className="text-sm text-[var(--color-text-tertiary)]">
        Use AI to automatically generate your diagram
      </p>
    </div>
  ),
};
