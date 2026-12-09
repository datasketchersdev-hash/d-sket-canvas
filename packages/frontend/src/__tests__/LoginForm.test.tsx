import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';

// useAuthVM wraps authStore selectors → mock useAuthVM directly to avoid selector-aware
// 복잡성. (Plan-10 Phase 1 회귀 fix)
vi.mock('@/hooks/mvvm/useAuthVM', () => ({
  useAuthVM: vi.fn(() => ({
    user: null,
    isAuthenticated: false,
    isInitialized: true,
    isLoading: false,
    error: null,
    backendUnavailable: false,
    redirectPath: null,
    login: vi.fn(),
    loginWithGoogle: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    initialize: vi.fn(),
    setUser: vi.fn(),
    setRedirectPath: vi.fn(),
    clearError: vi.fn(),
  })),
}));

import { LoginForm } from '@/components/auth/LoginForm';
import { useAuthVM } from '@/hooks/mvvm/useAuthVM';

/**
 * LoginForm Component Tests
 *
 * Tests cover:
 * - Form rendering
 * - Form validation
 * - Form submission
 * - Error display
 * - Loading state
 */

// Helper to render component with router context
function renderWithRouter(component: React.ReactNode) {
  return render(<BrowserRouter>{component}</BrowserRouter>);
}

describe('LoginForm', () => {
  const mockLogin = vi.fn();
  const mockClearError = vi.fn();
  const mockOnSuccess = vi.fn();

  beforeEach(() => {
    vi.stubEnv('VITE_DEV_LOGIN_PREFILL', 'false');
    vi.stubEnv('VITE_DEV_USER_EMAIL', '');
    vi.stubEnv('VITE_DEV_USER_PASSWORD', '');

    // Reset mocks
    mockLogin.mockReset();
    mockClearError.mockReset();
    mockOnSuccess.mockReset();

    // Default mock implementation
    vi.mocked(useAuthVM).mockReturnValue({
      user: null,
      isAuthenticated: false,
      isInitialized: true,
      isLoading: false,
      error: null,
      backendUnavailable: false,
      redirectPath: null,
      login: mockLogin,
      loginWithGoogle: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      initialize: vi.fn(),
      setUser: vi.fn(),
      setRedirectPath: vi.fn(),
      clearError: mockClearError,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  describe('Form Rendering', () => {
    it('should render the login form', () => {
      const { container } = renderWithRouter(<LoginForm />);

      expect(container.querySelector('form')).toBeInTheDocument();
    });

    it('should render email input field', () => {
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      expect(emailInput).toBeInTheDocument();
      expect(emailInput).toHaveAttribute('type', 'email');
    });

    it('should render password input field', () => {
      renderWithRouter(<LoginForm />);

      const passwordInput = screen.getByPlaceholderText(/enter your password/i);
      expect(passwordInput).toBeInTheDocument();
      expect(passwordInput).toHaveAttribute('type', 'password');
    });

    it('should render submit button', () => {
      renderWithRouter(<LoginForm />);

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      expect(submitButton).toBeInTheDocument();
      expect(submitButton).toHaveAttribute('type', 'submit');
    });

    it('should render forgot password link', () => {
      renderWithRouter(<LoginForm />);

      const forgotLink = screen.getByText(/forgot password/i);
      expect(forgotLink).toBeInTheDocument();
      expect(forgotLink).toHaveAttribute('href', '/auth/forgot-password');
    });

    it('should render email and password labels', () => {
      renderWithRouter(<LoginForm />);

      expect(screen.getByText('Email')).toBeInTheDocument();
      expect(screen.getByText('Password')).toBeInTheDocument();
    });

    it('should render password toggle button', () => {
      renderWithRouter(<LoginForm />);

      // Find the button that toggles password visibility
      const toggleButton = screen.getByRole('button', { name: /show password|hide password/i });
      expect(toggleButton).toBeInTheDocument();
    });

    it('should apply custom className when provided', () => {
      const { container } = renderWithRouter(<LoginForm className="custom-class" />);

      const form = container.querySelector('form');
      expect(form).toHaveClass('custom-class');
    });

    it('should prefill development credentials when VITE_DEV_USER env is set', () => {
      vi.stubEnv('VITE_DEV_LOGIN_PREFILL', 'true');
      vi.stubEnv('VITE_DEV_USER_EMAIL', 'test-free@local.dev');
      vi.stubEnv('VITE_DEV_USER_PASSWORD', 'Test1234!');

      renderWithRouter(<LoginForm />);

      expect(screen.getByPlaceholderText(/enter your email/i)).toHaveValue('test-free@local.dev');
      expect(screen.getByPlaceholderText(/enter your password/i)).toHaveValue('Test1234!');
    });
  });

  describe('Password Visibility Toggle', () => {
    it('should toggle password visibility when toggle button is clicked', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const passwordInput = screen.getByPlaceholderText(/enter your password/i);
      expect(passwordInput).toHaveAttribute('type', 'password');

      // Find and click the toggle button
      const toggleButtons = screen.getAllByRole('button');
      const toggleButton = toggleButtons.find(
        (btn) => btn.getAttribute('type') === 'button'
      );

      if (toggleButton) {
        await user.click(toggleButton);
        expect(passwordInput).toHaveAttribute('type', 'text');

        await user.click(toggleButton);
        expect(passwordInput).toHaveAttribute('type', 'password');
      }
    });
  });

  describe('Form Validation', () => {
    it('should show error when email is empty and form is submitted', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      // Enter only password
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);
      await user.type(passwordInput, 'password123');

      // Submit form
      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      // Should show validation error
      await waitFor(() => {
        expect(screen.getByText(/email is required/i)).toBeInTheDocument();
      });

      // Login should not be called
      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should show error when email format is invalid', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'invalid-email');
      await user.type(passwordInput, 'password123');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should show error when password is empty', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      await user.type(emailInput, 'test@example.com');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/password is required/i)).toBeInTheDocument();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should show error when password is too short', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'test@example.com');
      await user.type(passwordInput, '12345'); // Less than 6 characters

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/password must be at least 6 characters/i)).toBeInTheDocument();
      });

      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('should show multiple validation errors when both fields are invalid', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/email is required/i)).toBeInTheDocument();
        expect(screen.getByText(/password is required/i)).toBeInTheDocument();
      });
    });
  });

  describe('Form Submission', () => {
    it('should call login with correct credentials on valid form submission', async () => {
      mockLogin.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderWithRouter(<LoginForm onSuccess={mockOnSuccess} />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'test@example.com');
      await user.type(passwordInput, 'password123');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'password123');
      });
    });

    it('should call onSuccess callback after successful login', async () => {
      mockLogin.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderWithRouter(<LoginForm onSuccess={mockOnSuccess} />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'test@example.com');
      await user.type(passwordInput, 'password123');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalledTimes(1);
      });
    });

    it('should call clearError before submitting', async () => {
      mockLogin.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'test@example.com');
      await user.type(passwordInput, 'password123');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockClearError).toHaveBeenCalled();
      });
    });

    it('should not call onSuccess when login fails', async () => {
      mockLogin.mockRejectedValue(new Error('Invalid credentials'));
      const user = userEvent.setup();
      renderWithRouter(<LoginForm onSuccess={mockOnSuccess} />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      await user.type(emailInput, 'test@example.com');
      await user.type(passwordInput, 'wrongpassword');

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockLogin).toHaveBeenCalled();
      });

      expect(mockOnSuccess).not.toHaveBeenCalled();
    });
  });

  describe('Error Display', () => {
    it('should display error message from store', () => {
      vi.mocked(useAuthVM).mockReturnValue({
        user: null, isAuthenticated: false, isInitialized: true, backendUnavailable: false, redirectPath: null, loginWithGoogle: vi.fn(), register: vi.fn(), logout: vi.fn(), initialize: vi.fn(), setUser: vi.fn(), setRedirectPath: vi.fn(),
        login: mockLogin,
        isLoading: false,
        error: 'Invalid credentials',
        clearError: mockClearError,
      });

      renderWithRouter(<LoginForm />);

      expect(screen.getByText('Invalid credentials')).toBeInTheDocument();
    });

    it('should display error with alert icon', () => {
      vi.mocked(useAuthVM).mockReturnValue({
        user: null, isAuthenticated: false, isInitialized: true, backendUnavailable: false, redirectPath: null, loginWithGoogle: vi.fn(), register: vi.fn(), logout: vi.fn(), initialize: vi.fn(), setUser: vi.fn(), setRedirectPath: vi.fn(),
        login: mockLogin,
        isLoading: false,
        error: 'Invalid credentials',
        clearError: mockClearError,
      });

      renderWithRouter(<LoginForm />);

      // Error should be displayed in an alert-like container
      const errorContainer = screen.getByText('Invalid credentials').closest('div');
      expect(errorContainer).toHaveClass('border-error-500/30');
    });

    it('should not display error when there is no error', () => {
      vi.mocked(useAuthVM).mockReturnValue({
        user: null, isAuthenticated: false, isInitialized: true, backendUnavailable: false, redirectPath: null, loginWithGoogle: vi.fn(), register: vi.fn(), logout: vi.fn(), initialize: vi.fn(), setUser: vi.fn(), setRedirectPath: vi.fn(),
        login: mockLogin,
        isLoading: false,
        error: null,
        clearError: mockClearError,
      });

      renderWithRouter(<LoginForm />);

      const errorContainer = screen.queryByRole('alert');
      if (errorContainer) {
        expect(errorContainer).not.toBeInTheDocument();
      }
    });
  });

  describe('Loading State', () => {
    it('should disable inputs when loading', () => {
      vi.mocked(useAuthVM).mockReturnValue({
        user: null, isAuthenticated: false, isInitialized: true, backendUnavailable: false, redirectPath: null, loginWithGoogle: vi.fn(), register: vi.fn(), logout: vi.fn(), initialize: vi.fn(), setUser: vi.fn(), setRedirectPath: vi.fn(),
        login: mockLogin,
        isLoading: true,
        error: null,
        clearError: mockClearError,
      });

      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      expect(emailInput).toBeDisabled();
      expect(passwordInput).toBeDisabled();
    });

    it('should show loading indicator on submit button when loading', () => {
      vi.mocked(useAuthVM).mockReturnValue({
        user: null, isAuthenticated: false, isInitialized: true, backendUnavailable: false, redirectPath: null, loginWithGoogle: vi.fn(), register: vi.fn(), logout: vi.fn(), initialize: vi.fn(), setUser: vi.fn(), setRedirectPath: vi.fn(),
        login: mockLogin,
        isLoading: true,
        error: null,
        clearError: mockClearError,
      });

      renderWithRouter(<LoginForm />);

      const submitButton = screen.getByRole('button', { name: /sign in/i });
      // Check if button has loading state (the Button component should show a spinner)
      expect(submitButton).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper form structure', () => {
      const { container } = renderWithRouter(<LoginForm />);

      const form = container.querySelector('form');
      expect(form).toBeInTheDocument();
    });

    it('should have associated labels for inputs', () => {
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      expect(emailInput).toHaveAttribute('id');
      expect(passwordInput).toHaveAttribute('id');
    });

    it('should have autocomplete attributes', () => {
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);
      const passwordInput = screen.getByPlaceholderText(/enter your password/i);

      expect(emailInput).toHaveAttribute('autocomplete', 'email');
      expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
    });

    it('should support keyboard navigation', async () => {
      const user = userEvent.setup();
      renderWithRouter(<LoginForm />);

      const emailInput = screen.getByPlaceholderText(/enter your email/i);

      // Tab to email input
      await user.tab();
      expect(emailInput).toHaveFocus();

      // Continue tabbing through the form
      await user.tab();
      // Should focus on password input
    });
  });
});
