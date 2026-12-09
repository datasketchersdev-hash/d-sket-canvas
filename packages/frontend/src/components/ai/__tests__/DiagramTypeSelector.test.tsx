/**
 * DiagramTypeSelector — #95 grid min-width fix
 * Tests:
 * 1. Grid uses auto-fill/minmax instead of fixed lg:grid-cols-5
 * 2. All diagram type options are rendered
 * 3. onChange is called with the correct type on click
 * 4. Selected card is visually distinguished via CSS class
 */

import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { vi } from 'vitest';

vi.mock('@/lib/utils', () => ({
  cn: (...classes: (string | undefined | null | false)[]) =>
    classes.filter(Boolean).join(' '),
}));

vi.mock('lucide-react', () => {
  const NullIcon = () => null;
  return {
    GitBranch: NullIcon,
    Network: NullIcon,
    Workflow: NullIcon,
    Clock: NullIcon,
    Users: NullIcon,
    ArrowRight: NullIcon,
    Database: NullIcon,
    Layout: NullIcon,
    Settings: NullIcon,
    Shapes: NullIcon,
    Sparkles: NullIcon,
  };
});

import DiagramTypeSelector from '../DiagramTypeSelector';

const defaultProps = {
  value: 'auto' as const,
  onChange: vi.fn(),
  language: 'ko' as const,
};

describe('DiagramTypeSelector — #95 grid fix', () => {
  it('grid container uses auto-fill minmax, not fixed lg:grid-cols-5', () => {
    const { container } = render(<DiagramTypeSelector {...defaultProps} />);
    const grid = container.firstChild as HTMLElement;
    expect(grid.className).not.toContain('lg:grid-cols-5');
    expect(grid.className).toContain('minmax');
    expect(grid.className).toContain('auto-fill');
  });

  it('renders Auto (AI 추천) option', () => {
    render(<DiagramTypeSelector {...defaultProps} />);
    expect(screen.getByText('Auto (AI 추천)')).toBeInTheDocument();
  });

  it('renders standard diagram type options in Korean', () => {
    render(<DiagramTypeSelector {...defaultProps} />);
    expect(screen.getByText('마인드맵')).toBeInTheDocument();
    expect(screen.getByText('순서도')).toBeInTheDocument();
    expect(screen.getByText('아키텍처')).toBeInTheDocument();
  });

  it('calls onChange with correct type when a card is clicked', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DiagramTypeSelector {...defaultProps} onChange={onChange} />);

    await user.click(screen.getByText('마인드맵'));

    expect(onChange).toHaveBeenCalledWith('mindmap');
  });

  it('selected card has border-primary-500 class', () => {
    render(<DiagramTypeSelector {...defaultProps} value={'mindmap' as const} />);
    const btn = screen.getByText('마인드맵').closest('button');
    expect(btn!.className).toContain('border-primary-500');
  });

  it('non-selected card does not have border-primary-500', () => {
    render(<DiagramTypeSelector {...defaultProps} value={'auto' as const} />);
    const btn = screen.getByText('마인드맵').closest('button');
    expect(btn!.className).not.toContain('border-primary-500');
  });

  it('disabled prop applies cursor-not-allowed and opacity-50 to cards', () => {
    render(<DiagramTypeSelector {...defaultProps} disabled />);
    const btn = screen.getByText('마인드맵').closest('button');
    expect(btn!.className).toContain('cursor-not-allowed');
    expect(btn!.className).toContain('opacity-50');
  });

  it('accepts custom className merged into the grid', () => {
    const { container } = render(
      <DiagramTypeSelector {...defaultProps} className="custom-class" />
    );
    expect((container.firstChild as HTMLElement).className).toContain('custom-class');
  });
});
