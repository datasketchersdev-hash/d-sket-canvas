import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AIKeysSection } from '../AIKeysSection';

const mocks = vi.hoisted(() => ({
  useAiKeysState: {
    keys: [] as Array<{ provider: string; maskedKey: string }>,
    isLoading: false,
  },
  registerKey: vi.fn(),
  removeKey: vi.fn(),
}));

vi.mock('@/hooks/useAiKeys', () => ({
  useAiKeys: () => ({
    keys: mocks.useAiKeysState.keys,
    isLoading: mocks.useAiKeysState.isLoading,
    registerKey: mocks.registerKey,
    removeKey: mocks.removeKey,
  }),
}));

vi.mock('@/hooks/mvvm/useAIKeysSectionVM', () => ({
  useAIKeysSectionVM: () => ({ isAuthenticated: true, isDark: false }),
}));

vi.mock('@/hooks/mvvm/useByokDefaultsVM', () => ({
  useByokDefaultsVM: () => ({
    localProvider: 'openai',
    localModel: 'gpt-4o',
    saved: false,
    modelsForProvider: [{ id: 'gpt-4o', label: 'GPT-4o' }],
    handleProviderChange: vi.fn(),
    setLocalModel: vi.fn(),
    handleSave: vi.fn(),
  }),
}));

vi.mock('@/hooks/useTabKeyboard', () => ({
  useTabKeyboard: () => ({
    tabRefs: { current: [] },
    handleKeyDown: vi.fn(),
  }),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...classes: Array<string | undefined | false | null>) =>
    classes.filter(Boolean).join(' '),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/lib/ai/providerModels', () => ({
  PROVIDER_INFO: {
    anthropic: { label: 'Anthropic' },
    openai: { label: 'OpenAI' },
    gemini: { label: 'Google Gemini' },
  },
}));

vi.mock('lucide-react', () => {
  const Stub = () => <span />;
  return {
    KeyRound: Stub,
    Trash2: Stub,
    Eye: Stub,
    EyeOff: Stub,
    CheckCircle2: Stub,
    AlertCircle: Stub,
    Loader2: Stub,
    ExternalLink: Stub,
    ShieldCheck: Stub,
    Settings2: Stub,
  };
});

vi.mock('@d-sket/design-system', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    isLoading,
    ...rest
  }: {
    children: unknown;
    onClick?: () => void;
    disabled?: boolean;
    isLoading?: boolean;
  }) => (
    <button {...rest} onClick={onClick} disabled={disabled || isLoading}>
      {children}
    </button>
  ),
}));

describe('AIKeysSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.registerKey.mockReset();
    mocks.removeKey.mockReset();
    mocks.useAiKeysState.keys = [];
    mocks.useAiKeysState.isLoading = false;
    mocks.registerKey.mockResolvedValue({ provider: 'openai', maskedKey: 'mask-openai' });
    mocks.removeKey.mockResolvedValue(undefined);
  });

  it('renders via useAiKeys keys state and supports registering new key', async () => {
    render(<AIKeysSection />);

    expect(screen.getByText('aiKeys.title')).toBeInTheDocument();
    expect(screen.getByTestId('ai-key-input-anthropic')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ai-key-tab-openai'));
    const apiInput = screen.getByTestId('ai-key-input-openai');
    fireEvent.change(apiInput, { target: { value: 'test-openai-key-1234567890' } });
    fireEvent.click(screen.getByTestId('ai-key-save-openai'));

    await waitFor(() => {
      expect(mocks.registerKey).toHaveBeenCalledWith({
        provider: 'openai',
        apiKey: 'test-openai-key-1234567890',
      });
    });
  });

  it('uses useAiKeys removeKey when deleting a key', async () => {
    mocks.useAiKeysState.keys = [{ provider: 'openai', maskedKey: 'openai-mask' }];

    render(<AIKeysSection />);

    fireEvent.click(screen.getByTestId('ai-key-tab-openai'));
    expect(screen.getByTestId('ai-key-masked-openai')).toHaveTextContent('openai-mask');

    fireEvent.click(screen.getByTestId('ai-key-delete-openai'));
    fireEvent.click(screen.getByTestId('ai-key-confirm-delete-openai'));

    await waitFor(() => {
      expect(mocks.removeKey).toHaveBeenCalledWith('openai');
    });
  });
});
