import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from '../Dialog';

// Mock useMediaQuery to control mobile/desktop
vi.mock('@/hooks/useSwipeDismiss', () => ({
  useSwipeDismiss: () => ({
    swipeY: 0,
    isSwiping: false,
    sheetRef: { current: null },
    handleTouchStart: vi.fn(),
    handleTouchMove: vi.fn(),
    handleTouchEnd: vi.fn(),
  }),
}));

describe('Dialog variant prop', () => {
  it('renders with default variant (no extra ai classes)', () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby="desc">
          <DialogHeader>
            <DialogTitle>Default</DialogTitle>
            <DialogDescription id="desc">Default variant</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const title = screen.getByText('Default');
    expect(title).toBeTruthy();
    // Default variant should not have purple glow class
    const content = title.closest('[role="dialog"]') ?? title.closest('[class*="rounded"]');
    expect(content?.className).not.toContain('purple');
  });

  it('renders with variant=ai and applies purple glow styles', () => {
    render(
      <Dialog open>
        <DialogContent variant="ai" aria-describedby="desc">
          <DialogHeader>
            <DialogTitle>AI Dialog</DialogTitle>
            <DialogDescription id="desc">AI variant</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const title = screen.getByText('AI Dialog');
    expect(title).toBeTruthy();
    // AI variant should have purple-related classes
    const content = title.closest('[role="dialog"]') ?? title.closest('[class*="rounded"]');
    const classes = content?.className ?? '';
    expect(classes).toContain('purple');
    expect(classes).toContain('backdrop-blur');
  });

  it('variant prop defaults to "default"', () => {
    render(
      <Dialog open>
        <DialogContent aria-describedby="desc">
          <DialogHeader>
            <DialogTitle>Test</DialogTitle>
            <DialogDescription id="desc">desc</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    // Should not crash and should render
    expect(screen.getByText('Test')).toBeTruthy();
  });
});
