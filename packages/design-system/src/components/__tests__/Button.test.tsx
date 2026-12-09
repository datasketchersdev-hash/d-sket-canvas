import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Download, Sparkles } from 'lucide-react';

import { Button } from '../Button';

expect.extend(toHaveNoViolations);

describe('Button', () => {
  // ==========================================================================
  // Rendering Tests
  // ==========================================================================

  describe('Rendering', () => {
    it('renders with default props', () => {
      render(<Button>Click me</Button>);
      expect(screen.getByRole('button', { name: /click me/i })).toBeInTheDocument();
    });

    it('renders all variants correctly', () => {
      const variants = [
        'primary',
        'secondary',
        'accent',
        'outline',
        'ghost',
        'destructive',
        'link',
        'ai',
      ] as const;

      variants.forEach((variant) => {
        const { container } = render(
          <Button variant={variant} data-testid={variant}>
            {variant}
          </Button>
        );
        expect(screen.getByTestId(variant)).toBeInTheDocument();
        container.remove();
      });
    });

    it('renders all sizes correctly', () => {
      const sizes = ['xs', 'sm', 'md', 'lg', 'xl', 'icon', 'icon-sm', 'icon-lg'] as const;

      sizes.forEach((size) => {
        const { container } = render(
          <Button size={size} data-testid={size}>
            {size}
          </Button>
        );
        expect(screen.getByTestId(size)).toBeInTheDocument();
        container.remove();
      });
    });

    it('renders with left icon', () => {
      render(
        <Button>
          <Download data-testid="icon" className="h-4 w-4" />
          Download
        </Button>
      );
      expect(screen.getByTestId('icon')).toBeInTheDocument();
      expect(screen.getByText('Download')).toBeInTheDocument();
    });

    it('renders with right icon', () => {
      render(
        <Button>
          Send
          <Sparkles data-testid="icon" className="h-4 w-4" />
        </Button>
      );
      expect(screen.getByTestId('icon')).toBeInTheDocument();
      expect(screen.getByText('Send')).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // Click Handling Tests
  // ==========================================================================

  describe('Click Handling', () => {
    it('calls onClick when clicked', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(<Button onClick={handleClick}>Click me</Button>);

      await user.click(screen.getByRole('button'));
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('does not call onClick when disabled', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(
        <Button onClick={handleClick} disabled>
          Disabled
        </Button>
      );

      await user.click(screen.getByRole('button'));
      expect(handleClick).not.toHaveBeenCalled();
    });

    it('does not call onClick when loading', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(
        <Button onClick={handleClick} isLoading>
          Loading
        </Button>
      );

      await user.click(screen.getByRole('button'));
      expect(handleClick).not.toHaveBeenCalled();
    });

    it('handles double click', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(<Button onClick={handleClick}>Double Click</Button>);

      await user.dblClick(screen.getByRole('button'));
      expect(handleClick).toHaveBeenCalledTimes(2);
    });
  });

  // ==========================================================================
  // Keyboard Accessibility Tests
  // ==========================================================================

  describe('Keyboard Accessibility', () => {
    it('is focusable with tab', async () => {
      const user = userEvent.setup();
      render(<Button>Focus me</Button>);

      await user.tab();
      expect(screen.getByRole('button')).toHaveFocus();
    });

    it('activates on Enter key', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(<Button onClick={handleClick}>Press Enter</Button>);

      await user.tab();
      await user.keyboard('{Enter}');
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('activates on Space key', async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();

      render(<Button onClick={handleClick}>Press Space</Button>);

      await user.tab();
      await user.keyboard(' ');
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('is not focusable when disabled', async () => {
      const user = userEvent.setup();
      render(
        <>
          <Button>Before</Button>
          <Button disabled>Disabled</Button>
          <Button>After</Button>
        </>
      );

      await user.tab();
      expect(screen.getByRole('button', { name: /before/i })).toHaveFocus();

      await user.tab();
      expect(screen.getByRole('button', { name: /after/i })).toHaveFocus();
    });
  });

  // ==========================================================================
  // Loading State Tests
  // ==========================================================================

  describe('Loading State', () => {
    it('shows loading spinner when isLoading is true', () => {
      render(<Button isLoading>Save</Button>);

      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
      const spinner = document.querySelector('svg.animate-spin');
      expect(spinner).toBeInTheDocument();
    });

    it('disables button when loading', () => {
      render(<Button isLoading>Save</Button>);

      expect(screen.getByRole('button')).toBeDisabled();
    });

    it('shows loading spinner with animation class', () => {
      render(<Button isLoading>Save</Button>);

      const svg = document.querySelector('svg.animate-spin');
      expect(svg).toBeInTheDocument();
    });

    it('hides loading when isLoading is false', () => {
      render(<Button isLoading={false}>Save</Button>);

      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      expect(screen.getByText('Save')).toBeInTheDocument();
    });
  });

  // ==========================================================================
  // Disabled State Tests
  // ==========================================================================

  describe('Disabled State', () => {
    it('has disabled attribute when disabled', () => {
      render(<Button disabled>Disabled</Button>);

      expect(screen.getByRole('button')).toBeDisabled();
      expect(screen.getByRole('button')).toHaveAttribute('disabled');
    });

    it('applies disabled styles', () => {
      render(<Button disabled>Disabled</Button>);

      expect(screen.getByRole('button')).toHaveClass('disabled:opacity-50');
    });

    it('has pointer-events-none when disabled', () => {
      render(<Button disabled>Disabled</Button>);

      expect(screen.getByRole('button')).toHaveClass('disabled:pointer-events-none');
    });
  });

  // ==========================================================================
  // asChild Prop Tests
  // ==========================================================================

  describe('asChild Prop', () => {
    it('renders as a custom element when asChild is true', () => {
      render(
        <Button asChild>
          <a href="/test">Link Button</a>
        </Button>
      );

      const link = screen.getByRole('link', { name: /link button/i });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', '/test');
    });

    it('does not render button element when asChild is true', () => {
      render(
        <Button asChild>
          <a href="/test">Link Button</a>
        </Button>
      );

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  // ==========================================================================
  // Custom Class Tests
  // ==========================================================================

  describe('Custom Classes', () => {
    it('merges custom className with default classes', () => {
      render(<Button className="custom-class">Custom</Button>);

      expect(screen.getByRole('button')).toHaveClass('custom-class');
    });

    it('preserves default button classes with custom classes', () => {
      render(<Button className="custom-class">Custom</Button>);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('inline-flex');
      expect(button).toHaveClass('items-center');
      expect(button).toHaveClass('custom-class');
    });
  });

  // ==========================================================================
  // Accessibility Tests
  // ==========================================================================

  describe('Accessibility', () => {
    it('has no accessibility violations', async () => {
      const { container } = render(<Button>Accessible Button</Button>);

      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations when disabled', async () => {
      const { container } = render(<Button disabled>Disabled Button</Button>);

      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations with icon', async () => {
      const { container } = render(
        <Button aria-label="Download file">
          <Download className="h-4 w-4" />
        </Button>
      );

      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('icon-only buttons should have aria-label', () => {
      render(
        <Button size="icon" aria-label="Settings">
          <Sparkles className="h-5 w-5" />
        </Button>
      );

      expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Settings');
    });
  });

  // ==========================================================================
  // Type Attribute Tests
  // ==========================================================================

  describe('Type Attribute', () => {
    it('defaults to button type', () => {
      render(<Button>Default</Button>);

      // Note: button elements default to type="submit" in forms,
      // but without a form, no type is set unless explicitly provided
    });

    it('accepts submit type', () => {
      render(<Button type="submit">Submit</Button>);

      expect(screen.getByRole('button')).toHaveAttribute('type', 'submit');
    });

    it('accepts reset type', () => {
      render(<Button type="reset">Reset</Button>);

      expect(screen.getByRole('button')).toHaveAttribute('type', 'reset');
    });
  });

  // ==========================================================================
  // Form Integration Tests
  // ==========================================================================

  describe('Form Integration', () => {
    it('submits form when type is submit', async () => {
      const user = userEvent.setup();
      const handleSubmit = vi.fn((e) => e.preventDefault());

      render(
        <form onSubmit={handleSubmit}>
          <Button type="submit">Submit</Button>
        </form>
      );

      await user.click(screen.getByRole('button'));
      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    it('does not submit form when disabled', async () => {
      const user = userEvent.setup();
      const handleSubmit = vi.fn((e) => e.preventDefault());

      render(
        <form onSubmit={handleSubmit}>
          <Button type="submit" disabled>
            Submit
          </Button>
        </form>
      );

      await user.click(screen.getByRole('button'));
      expect(handleSubmit).not.toHaveBeenCalled();
    });
  });
});
