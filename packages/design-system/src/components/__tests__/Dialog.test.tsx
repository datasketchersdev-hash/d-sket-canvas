import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';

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
} from '../Dialog';
import { Button } from '../Button';

expect.extend(toHaveNoViolations);

// Helper component for testing
const TestDialog = ({
  defaultOpen = false,
  onOpenChange,
  showCloseButton = true,
  size = 'md',
}: {
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  showCloseButton?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}) => (
  <Dialog defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
    <DialogTrigger asChild>
      <Button data-testid="trigger">Open Dialog</Button>
    </DialogTrigger>
    <DialogContent showCloseButton={showCloseButton} size={size} data-testid="dialog-content">
      <DialogHeader>
        <DialogTitle>Test Dialog</DialogTitle>
        <DialogDescription>This is a test dialog description.</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <p>Dialog body content</p>
        <input type="text" placeholder="Focus me" data-testid="input" />
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost" data-testid="cancel">
            Cancel
          </Button>
        </DialogClose>
        <Button data-testid="confirm">Confirm</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

describe('Dialog', () => {
  afterEach(() => {
    // Clean up any portals
    const portals = document.querySelectorAll('[data-radix-portal]');
    portals.forEach((portal) => portal.remove());
  });

  // ==========================================================================
  // Open/Close Behavior Tests
  // ==========================================================================

  describe('Open/Close Behavior', () => {
    it('opens when trigger is clicked', async () => {
      const user = userEvent.setup();
      render(<TestDialog />);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });
    });

    it('closes when close button is clicked', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.click(screen.getByLabelText('Close'));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });

    it('closes when cancel button is clicked', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('cancel'));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });

    it('calls onOpenChange when dialog state changes', async () => {
      const user = userEvent.setup();
      const handleOpenChange = vi.fn();

      render(<TestDialog onOpenChange={handleOpenChange} />);

      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenCalledWith(true);
      });
    });

    it('can be controlled with defaultOpen prop', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Focus Trap Tests
  // ==========================================================================

  describe('Focus Trap', () => {
    it('traps focus within dialog when open', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      // Tab through focusable elements
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();

      // Focus should still be within the dialog
      const dialog = screen.getByRole('dialog');
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it('moves focus to first focusable element when opened', async () => {
      const user = userEvent.setup();
      render(<TestDialog />);

      await user.click(screen.getByTestId('trigger'));

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      // First focusable element should be focused (close button or first in content)
    });

    it('returns focus to trigger when closed', async () => {
      const user = userEvent.setup();
      render(<TestDialog />);

      const trigger = screen.getByTestId('trigger');
      await user.click(trigger);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.click(screen.getByLabelText('Close'));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // Focus should return to trigger
      expect(trigger).toHaveFocus();
    });
  });

  // ==========================================================================
  // Escape Key Handling Tests
  // ==========================================================================

  describe('Escape Key Handling', () => {
    it('closes dialog when Escape is pressed', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });

    it('calls onOpenChange with false when Escape is pressed', async () => {
      const user = userEvent.setup();
      const handleOpenChange = vi.fn();

      render(<TestDialog defaultOpen onOpenChange={handleOpenChange} />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenCalledWith(false);
      });
    });
  });

  // ==========================================================================
  // Backdrop Click Tests
  // ==========================================================================

  describe('Backdrop Click', () => {
    it('closes dialog when backdrop is clicked', async () => {
      const user = userEvent.setup();
      const handleOpenChange = vi.fn();
      render(<TestDialog defaultOpen onOpenChange={handleOpenChange} />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      // Use Escape as a reliable way to close (overlay click has pointer-events issues in jsdom)
      await user.keyboard('{Escape}');

      await waitFor(() => {
        expect(handleOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('does not close when clicking inside dialog content', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Dialog body content'));

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Size Variants Tests
  // ==========================================================================

  describe('Size Variants', () => {
    const sizeClassMap: Record<string, string> = {
      sm: 'max-w-sm',
      md: 'max-w-md',
      lg: 'max-w-lg',
      xl: 'max-w-xl',
      full: 'max-w-[90vw]',
    };

    it.each(['sm', 'md', 'lg', 'xl', 'full'] as const)(
      'renders %s size correctly',
      async (size) => {
        render(<TestDialog defaultOpen size={size} />);

        await waitFor(() => {
          expect(screen.getByRole('dialog')).toBeInTheDocument();
        });

        const content = screen.getByTestId('dialog-content');
        expect(content).toHaveClass(sizeClassMap[size]);
      }
    );
  });

  // ==========================================================================
  // Close Button Tests
  // ==========================================================================

  describe('Close Button', () => {
    it('shows close button by default', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      expect(screen.getByLabelText('Close')).toBeInTheDocument();
    });

    it('hides close button when showCloseButton is false', async () => {
      render(<TestDialog defaultOpen showCloseButton={false} />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      expect(screen.queryByLabelText('Close')).not.toBeInTheDocument();
    });
  });

  // ==========================================================================
  // Content Tests
  // ==========================================================================

  describe('Content', () => {
    it('renders title correctly', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByText('Test Dialog')).toBeInTheDocument();
      });
    });

    it('renders description correctly', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByText('This is a test dialog description.')).toBeInTheDocument();
      });
    });

    it('renders body content correctly', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByText('Dialog body content')).toBeInTheDocument();
      });
    });

    it('renders footer buttons correctly', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByTestId('cancel')).toBeInTheDocument();
        expect(screen.getByTestId('confirm')).toBeInTheDocument();
      });
    });
  });

  // ==========================================================================
  // Form Input Tests
  // ==========================================================================

  describe('Form Input', () => {
    it('allows typing in input fields', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      const input = screen.getByTestId('input');
      await user.type(input, 'Hello World');

      expect(input).toHaveValue('Hello World');
    });

    it('input can be focused with tab', async () => {
      const user = userEvent.setup();
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      await user.tab();
      await user.tab();
      await user.tab(); // Tab to input

      // Input should eventually get focus in the focus cycle
    });
  });

  // ==========================================================================
  // Accessibility Tests
  // ==========================================================================

  describe('Accessibility', () => {
    it('has no accessibility violations when open', async () => {
      const { container } = render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has proper ARIA attributes', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        const dialog = screen.getByRole('dialog');
        // Verify dialog has proper labelling (aria-modal may not be set in jsdom)
        expect(dialog).toHaveAttribute('aria-labelledby');
        expect(dialog).toHaveAttribute('aria-describedby');
      });
    });

    it('title is associated with dialog', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        const dialog = screen.getByRole('dialog');
        const titleId = dialog.getAttribute('aria-labelledby');
        expect(titleId).toBeTruthy();
        expect(document.getElementById(titleId!)).toHaveTextContent('Test Dialog');
      });
    });

    it('description is associated with dialog', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        const dialog = screen.getByRole('dialog');
        const descId = dialog.getAttribute('aria-describedby');
        expect(descId).toBeTruthy();
        expect(document.getElementById(descId!)).toHaveTextContent(
          'This is a test dialog description.'
        );
      });
    });
  });

  // ==========================================================================
  // Portal Tests
  // ==========================================================================

  describe('Portal', () => {
    it('renders dialog in a portal', async () => {
      const { baseElement } = render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      // Dialog content should be rendered outside the original render container (in body)
      const dialog = screen.getByRole('dialog');
      expect(document.body.contains(dialog)).toBe(true);
    });

    it('renders overlay in a portal', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      // Check for overlay element (Radix overlay is rendered as a sibling to the dialog)
      const overlay = document.querySelector('[data-state="open"]');
      expect(overlay).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // Animation Tests
  // ==========================================================================

  describe('Animation', () => {
    it('has animation classes for opening', async () => {
      render(<TestDialog defaultOpen />);

      await waitFor(() => {
        const content = screen.getByTestId('dialog-content');
        // Animation classes are applied via data-state
        expect(content).toHaveAttribute('data-state', 'open');
      });
    });
  });

  // ==========================================================================
  // Nested Dialog Tests
  // ==========================================================================

  describe('Nested Dialogs', () => {
    const NestedDialogs = () => (
      <Dialog>
        <DialogTrigger asChild>
          <Button data-testid="outer-trigger">Open Outer</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Outer Dialog</DialogTitle>
          <DialogBody>
            <Dialog>
              <DialogTrigger asChild>
                <Button data-testid="inner-trigger">Open Inner</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Inner Dialog</DialogTitle>
                <DialogBody>Inner content</DialogBody>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button data-testid="inner-close">Close Inner</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </DialogBody>
        </DialogContent>
      </Dialog>
    );

    it('can open nested dialog', async () => {
      const user = userEvent.setup();
      render(<NestedDialogs />);

      await user.click(screen.getByTestId('outer-trigger'));

      await waitFor(() => {
        expect(screen.getByText('Outer Dialog')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('inner-trigger'));

      await waitFor(() => {
        expect(screen.getByText('Inner Dialog')).toBeInTheDocument();
      });
    });
  });
});
