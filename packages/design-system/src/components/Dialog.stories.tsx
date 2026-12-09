import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent, expect } from '@storybook/test';
import { useState } from 'react';
import { Trash2, AlertTriangle, Settings, User, Sparkles } from 'lucide-react';

import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogClose,
} from './Dialog';
import { Button } from './Button';
import { Input } from './Input';
import { Label } from './Label';

const meta: Meta<typeof Dialog> = {
  title: 'Components/UI/Dialog',
  component: Dialog,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'An accessible modal dialog component built on Radix UI. Supports focus trapping, escape key handling, and backdrop click dismissal.',
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Basic Dialog
// ============================================================================

export const Basic: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Basic Dialog</DialogTitle>
          <DialogDescription>
            This is a basic dialog with a title and description.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-[var(--color-text-secondary)]">
            Dialog content goes here. You can add any content including forms,
            images, or other components.
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Confirmation Dialog
// ============================================================================

export const Confirmation: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="destructive">
          <Trash2 className="h-4 w-4" />
          Delete Item
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-error-100 dark:bg-error-900/30">
              <AlertTriangle className="h-5 w-5 text-error-500" />
            </div>
            <div>
              <DialogTitle>Delete Canvas</DialogTitle>
              <DialogDescription>
                This action cannot be undone.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogBody>
          <p className="text-[var(--color-text-secondary)]">
            Are you sure you want to delete this canvas? All data associated
            with it will be permanently removed from our servers.
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button variant="destructive">
            <Trash2 className="h-4 w-4" />
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Form Dialog
// ============================================================================

export const FormDialog: Story = {
  render: () => {
    const FormDialogExample = () => {
      const [name, setName] = useState('');
      const [email, setEmail] = useState('');

      return (
        <Dialog>
          <DialogTrigger asChild>
            <Button>
              <User className="h-4 w-4" />
              Edit Profile
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Profile</DialogTitle>
              <DialogDescription>
                Make changes to your profile. Click save when you&apos;re done.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <form className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    placeholder="Enter your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </form>
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button>Save Changes</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    };
    return <FormDialogExample />;
  },
};

// ============================================================================
// Nested Dialogs
// ============================================================================

export const NestedDialogs: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Settings className="h-4 w-4" />
          Settings
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Manage your application settings.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] p-4">
              <div>
                <p className="font-medium text-[var(--color-text-primary)]">
                  Delete Account
                </p>
                <p className="text-sm text-[var(--color-text-tertiary)]">
                  Permanently delete your account and all data
                </p>
              </div>
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm">
                    Delete
                  </Button>
                </DialogTrigger>
                <DialogContent size="sm">
                  <DialogHeader>
                    <DialogTitle>Confirm Deletion</DialogTitle>
                    <DialogDescription>
                      This is a nested confirmation dialog.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogBody>
                    <p className="text-[var(--color-text-secondary)]">
                      Are you absolutely sure? This will permanently delete your
                      account.
                    </p>
                  </DialogBody>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="ghost">Cancel</Button>
                    </DialogClose>
                    <Button variant="destructive">Yes, Delete</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Different Sizes
// ============================================================================

export const SizeSmall: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Small Dialog</Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Small Dialog</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="text-[var(--color-text-secondary)]">
            This is a small dialog, perfect for confirmations.
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button>OK</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

export const SizeLarge: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Large Dialog</Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Large Dialog</DialogTitle>
          <DialogDescription>
            A larger dialog for more complex content.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-lg border border-[var(--color-border)] p-4"
              >
                <p className="font-medium">Section {i}</p>
                <p className="text-sm text-[var(--color-text-tertiary)]">
                  Content for section {i}
                </p>
              </div>
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

export const SizeXL: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Extra Large Dialog</Button>
      </DialogTrigger>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Extra Large Dialog</DialogTitle>
          <DialogDescription>
            An extra large dialog for complex workflows.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="grid grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="aspect-video rounded-lg border border-[var(--color-border)] p-4 flex items-center justify-center"
              >
                <span className="text-[var(--color-text-tertiary)]">
                  Content {i}
                </span>
              </div>
            ))}
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button>Save All</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Without Close Button
// ============================================================================

export const NoCloseButton: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open Modal</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Required Action</DialogTitle>
          <DialogDescription>
            You must complete this action to continue.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-[var(--color-text-secondary)]">
            This dialog doesn&apos;t have a close button. Use the buttons below.
          </p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button>I Understand</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// AI Feature Dialog
// ============================================================================

export const AIFeatureDialog: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ai">
          <Sparkles className="h-4 w-4" />
          AI Generate
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-ai">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <DialogTitle>AI Diagram Generator</DialogTitle>
              <DialogDescription>
                Describe what you want to create and AI will generate it for you.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="prompt">Prompt</Label>
              <textarea
                id="prompt"
                className="w-full h-32 px-3 py-2 text-sm rounded-lg border border-[var(--color-border)] bg-transparent resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Describe the diagram you want to create..."
              />
            </div>
            <div className="flex gap-2">
              {['Mind Map', 'Flowchart', 'Architecture'].map((type) => (
                <button
                  key={type}
                  className="px-3 py-1.5 text-sm rounded-full border border-[var(--color-border)] hover:border-primary-300 hover:bg-[var(--color-hover)]"
                >
                  {type}
                </button>
              ))}
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button variant="ai">
            <Sparkles className="h-4 w-4" />
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Mobile Responsive
// ============================================================================

export const MobileResponsive: Story = {
  parameters: {
    viewport: {
      defaultViewport: 'mobile',
    },
  },
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open on Mobile</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mobile Dialog</DialogTitle>
          <DialogDescription>
            This dialog is responsive and works well on mobile devices.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <p className="text-[var(--color-text-secondary)]">
              The dialog adapts to smaller screens with proper padding and sizing.
            </p>
            <Input placeholder="Enter something..." />
          </div>
        </DialogBody>
        <DialogFooter className="flex-col sm:flex-row">
          <DialogClose asChild>
            <Button variant="ghost" className="w-full sm:w-auto">
              Cancel
            </Button>
          </DialogClose>
          <Button className="w-full sm:w-auto">Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const OpenCloseInteraction: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button data-testid="open-dialog">Open Dialog</Button>
      </DialogTrigger>
      <DialogContent data-testid="dialog-content">
        <DialogHeader>
          <DialogTitle>Test Dialog</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p>Dialog content</p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button data-testid="close-dialog">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Find and click the open button
    const openButton = canvas.getByTestId('open-dialog');
    await userEvent.click(openButton);

    // Dialog should be open (check for title)
    await expect(
      await within(document.body).findByText('Test Dialog')
    ).toBeVisible();
  },
};

export const EscapeKeyClose: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button data-testid="open-dialog">Open Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Escape Test</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p>Press Escape to close</p>
        </DialogBody>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Open the dialog
    const openButton = canvas.getByTestId('open-dialog');
    await userEvent.click(openButton);

    // Dialog should be open
    await expect(
      await within(document.body).findByText('Escape Test')
    ).toBeVisible();

    // Press Escape
    await userEvent.keyboard('{Escape}');
  },
};

export const FocusTrap: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button data-testid="open-dialog">Open Dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Focus Trap Test</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <Input placeholder="First input" data-testid="first-input" />
            <Input placeholder="Second input" data-testid="second-input" />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button data-testid="footer-button">Submit</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Open the dialog
    const openButton = canvas.getByTestId('open-dialog');
    await userEvent.click(openButton);

    // Tab through focusable elements
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    // Focus should stay within dialog
  },
};

// ============================================================================
// AI Variant (#1287) — frosted-white + purple glow
// ============================================================================

export const AIVariant: Story = {
  name: 'variant=ai',
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Sparkles className="mr-2 h-4 w-4" />
          Open AI Dialog
        </Button>
      </DialogTrigger>
      <DialogContent variant="ai" size="md">
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-500" />
              AI Generate
            </span>
          </DialogTitle>
          <DialogDescription>
            Frosted-white glass with subtle purple glow signature.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <div>
              <Label htmlFor="prompt">Prompt</Label>
              <Input
                id="prompt"
                placeholder="Describe the diagram you want to create..."
                className="mt-1"
              />
            </div>
            <p className="text-xs text-zinc-400">
              variant=ai applies: backdrop-blur-2xl, purple 8% glow, frosted border
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button>
            <Sparkles className="mr-2 h-4 w-4" />
            Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

export const AIVariantLarge: Story = {
  name: 'variant=ai (lg)',
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Open Large AI Dialog</Button>
      </DialogTrigger>
      <DialogContent variant="ai" size="lg">
        <DialogHeader>
          <DialogTitle>AI Meeting Structuring</DialogTitle>
          <DialogDescription>
            Large variant with AI glass styling for complex workflows.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="h-[200px] flex items-center justify-center rounded-lg border border-dashed border-purple-200/50 dark:border-purple-500/20">
            <span className="text-sm text-zinc-400">Content area</span>
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
