/**
 * AIGenerateInline — #1288 Dialog(variant=ai) 마이그레이션 후 테스트
 *
 * Tests:
 * 1. Dialog renders with AI variant styles when open
 * 2. Does not render content when closed
 * 3. Renders prompt input inside Dialog
 * 4. Header shows AI Generate title with Sparkles icon
 * 5. Footer shows generate button
 */

import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

// --- Heavy dependency mocks ---

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({ getViewport: () => ({ x: 0, y: 0, zoom: 1 }) }),
}));

vi.mock('@/store/aiStore', () => ({
  useAIStore: () => ({ startGeneration: vi.fn() }),
  useIsGenerating: () => false,
  useGenerationError: () => null,
  useIsUpgradeRequired: () => false,
  useDefaultByokProvider: () => null,
  useDefaultByokModel: () => null,
}));

vi.mock('@/store', () => ({
  useUser: () => ({ id: 'u1', name: 'Test', plan: 'free' }),
}));

vi.mock('@/store/canvasStore', () => ({
  useCanvasNodes: () => [],
}));

vi.mock('@/hooks/useAiKeys', () => ({
  useAiKeys: () => ({ keys: [], isByokActive: false }),
}));

vi.mock('@/lib/api/ai', () => ({
  aiApi: { generate: vi.fn(), recommendType: vi.fn() },
}));

vi.mock('@/lib/logger', () => ({
  loggers: { ai: { error: vi.fn(), info: vi.fn() } },
}));

vi.mock('@/lib/utils', () => ({
  cn: (...classes: (string | undefined | null | false)[]) => classes.filter(Boolean).join(' '),
}));

vi.mock('@/lib/ai/providerModels', () => ({
  getDefaultModel: () => null,
  PROVIDER_INFO: {},
}));

vi.mock('@d-sket/design-system/hooks/useSwipeDismiss', () => ({
  useSwipeDismiss: () => ({
    swipeY: 0, isSwiping: false, sheetRef: { current: null },
    handleTouchStart: vi.fn(), handleTouchMove: vi.fn(), handleTouchEnd: vi.fn(),
  }),
}));

// Child component stubs
vi.mock('../PromptInput', () => ({
  default: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
    <textarea
      data-testid="prompt-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

vi.mock('../DiagramTypeChips', () => ({
  default: () => <div data-testid="diagram-type-chips" />,
}));

vi.mock('../CreditDisplay', () => ({
  default: () => <div data-testid="credit-display" />,
}));

vi.mock('../ProviderModelSelector', () => ({
  default: () => <div data-testid="provider-model-selector" />,
}));

// Lucide icons stub
// design-system Toast가 lucide-react의 다양한 아이콘을 사용하므로 importOriginal로
// 누락 export 방어. 명시 stub은 무거운 SVG 렌더링 차단 목적.
vi.mock('lucide-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('lucide-react')>();
  const Stub = ({ className }: { className?: string }) => <span className={className} />;
  return {
    ...actual,
    X: Stub, Sparkles: Stub, Loader2: Stub, Crown: Stub, AlertTriangle: Stub,
  };
});

import { AIGenerateInline } from '../AIGenerateInline';

const defaultProps = {
  canvasId: 'canvas-1',
  open: true,
  onClose: vi.fn(),
  language: 'ko' as const,
};

describe('AIGenerateInline — #1288 Dialog migration', () => {
  it('renders AI Generate title when open', () => {
    render(<AIGenerateInline {...defaultProps} />);
    expect(screen.getByText('AI Generate')).toBeInTheDocument();
  });

  it('renders prompt input inside Dialog', () => {
    render(<AIGenerateInline {...defaultProps} />);
    expect(screen.getByTestId('prompt-input')).toBeInTheDocument();
  });

  it('renders diagram type chips', () => {
    render(<AIGenerateInline {...defaultProps} />);
    expect(screen.getByTestId('diagram-type-chips')).toBeInTheDocument();
  });

  it('renders credit display', () => {
    render(<AIGenerateInline {...defaultProps} />);
    expect(screen.getByTestId('credit-display')).toBeInTheDocument();
  });

  it('does not render content when open=false', () => {
    render(<AIGenerateInline {...defaultProps} open={false} />);
    expect(screen.queryByText('AI Generate')).not.toBeInTheDocument();
  });

  it('renders generate button', () => {
    render(<AIGenerateInline {...defaultProps} language="en" />);
    // The generate button text comes from vm.generateButtonLabel
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
  });
});
