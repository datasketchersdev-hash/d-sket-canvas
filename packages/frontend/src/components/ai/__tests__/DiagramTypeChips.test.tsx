/**
 * DiagramTypeChips Unit Tests — #1192/#41
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DiagramTypeChips, CHIP_TYPES } from '../DiagramTypeChips';

const mockUseIsMobile = vi.fn(() => false);
const mockShowInfo = vi.fn();

vi.mock('@/hooks/useIsMobile', () => ({
  useIsMobile: () => mockUseIsMobile(),
}));

vi.mock('@/hooks/mvvm/useToastVM', () => ({
  useToastVM: () => ({ showInfo: mockShowInfo }),
}));

const defaultProps = {
  onSelect: vi.fn(),
  language: 'en' as const,
};

describe('DiagramTypeChips', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseIsMobile.mockReturnValue(false);
  });

  it('renders all 9 diagram types by default without Show all/less controls', () => {
    render(<DiagramTypeChips {...defaultProps} />);

    for (const chip of CHIP_TYPES) {
      expect(screen.getByRole('button', { name: chip.labelEn })).toBeInTheDocument();
    }

    expect(screen.queryByText(/Show all/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Show less/i)).not.toBeInTheDocument();
  });

  it('keeps chip labels out of the visible button content', () => {
    render(<DiagramTypeChips {...defaultProps} />);

    expect(screen.queryByText('Mind Map')).not.toBeInTheDocument();
    expect(screen.queryByText('Flowchart')).not.toBeInTheDocument();
  });

  it('calls onSelect when an icon chip is clicked', () => {
    const onSelect = vi.fn();
    render(<DiagramTypeChips {...defaultProps} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: 'Mind Map' }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledWith('mindmap');
  });

  it('applies selected styling to the selected chip', () => {
    render(<DiagramTypeChips {...defaultProps} selectedType="flowchart" />);

    const selectedChip = screen.getByRole('button', { name: 'Flowchart', pressed: true });

    expect(selectedChip).toHaveClass('bg-[var(--color-button-selected)]');
  });

  it('disables every chip when disabled=true', () => {
    render(<DiagramTypeChips {...defaultProps} disabled />);

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(CHIP_TYPES.length);
    buttons.forEach(btn => {
      expect(btn).toBeDisabled();
    });
  });

  it('uses Korean accessible labels when language="ko"', () => {
    render(<DiagramTypeChips {...defaultProps} language="ko" />);

    expect(screen.getByRole('button', { name: '마인드맵' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '순서도' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '시퀀스' })).toBeInTheDocument();
  });

  it('shows a short label toast on mobile tap', () => {
    const onSelect = vi.fn();
    mockUseIsMobile.mockReturnValue(true);

    render(<DiagramTypeChips {...defaultProps} onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: 'Architecture' }));

    expect(onSelect).toHaveBeenCalledWith('architecture');
    expect(mockShowInfo).toHaveBeenCalledWith('Architecture', undefined, { duration: 1000 });
  });
});
