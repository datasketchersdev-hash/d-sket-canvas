import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent, expect } from '@storybook/test';
import { Mail, Lock, Search as SearchIcon, Eye, EyeOff, AlertCircle, CheckCircle } from 'lucide-react';
import { useState } from 'react';

import { Input } from './Input';
import { Label } from './Label';

const meta: Meta<typeof Input> = {
  title: 'Components/UI/Input',
  component: Input,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A flexible input component with variants, error handling, and icon support. Built on top of the native input element.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['default', 'error', 'success'],
      description: 'Visual variant of the input',
    },
    size: {
      control: 'select',
      options: ['sm', 'md', 'lg'],
      description: 'Size of the input',
    },
    type: {
      control: 'select',
      options: ['text', 'password', 'email', 'number', 'search', 'tel', 'url'],
      description: 'HTML input type',
    },
    error: {
      control: 'text',
      description: 'Error message to display',
    },
    disabled: {
      control: 'boolean',
      description: 'Disables the input',
    },
  },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

// ============================================================================
// Basic Types
// ============================================================================

export const Default: Story = {
  args: {
    placeholder: 'Enter text...',
  },
};

export const Text: Story = {
  args: {
    type: 'text',
    placeholder: 'Enter your name',
  },
};

export const Email: Story = {
  args: {
    type: 'email',
    placeholder: 'Enter your email',
  },
  render: (args) => (
    <div className="space-y-2">
      <Label htmlFor="email">Email</Label>
      <Input {...args} id="email" leftElement={<Mail className="h-4 w-4" />} />
    </div>
  ),
};

export const Password: Story = {
  render: () => {
    const PasswordInput = () => {
      const [showPassword, setShowPassword] = useState(false);
      return (
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            placeholder="Enter your password"
            leftElement={<Lock className="h-4 w-4" />}
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="p-0.5 hover:text-[var(--color-text-primary)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            }
          />
        </div>
      );
    };
    return <PasswordInput />;
  },
};

export const SearchInput: Story = {
  args: {
    type: 'search',
    placeholder: 'Search...',
  },
  render: (args) => (
    <Input {...args} leftElement={<SearchIcon className="h-4 w-4" />} />
  ),
};

// ============================================================================
// With Labels and Helper Text
// ============================================================================

export const WithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="username">Username</Label>
      <Input id="username" placeholder="Enter your username" />
    </div>
  ),
};

export const WithHelperText: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="username2">Username</Label>
      <Input id="username2" placeholder="Enter your username" />
      <p className="text-xs text-[var(--color-text-tertiary)]">
        Your username must be between 3-20 characters.
      </p>
    </div>
  ),
};

export const RequiredField: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="required-email">
        Email <span className="text-error-500">*</span>
      </Label>
      <Input
        id="required-email"
        type="email"
        placeholder="you@example.com"
        required
        leftElement={<Mail className="h-4 w-4" />}
      />
    </div>
  ),
};

// ============================================================================
// Sizes
// ============================================================================

export const SizeSmall: Story = {
  args: {
    size: 'sm',
    placeholder: 'Small input',
  },
};

export const SizeMedium: Story = {
  args: {
    size: 'md',
    placeholder: 'Medium input',
  },
};

export const SizeLarge: Story = {
  args: {
    size: 'lg',
    placeholder: 'Large input',
  },
};

export const AllSizes: Story = {
  render: () => (
    <div className="space-y-3">
      <Input size="sm" placeholder="Small input" />
      <Input size="md" placeholder="Medium input" />
      <Input size="lg" placeholder="Large input" />
    </div>
  ),
};

// ============================================================================
// States
// ============================================================================

export const ErrorState: Story = {
  args: {
    variant: 'error',
    placeholder: 'Enter email',
    error: 'Please enter a valid email address',
    id: 'error-input',
  },
  render: (args) => (
    <div className="space-y-2">
      <Label htmlFor="error-input">Email</Label>
      <Input {...args} leftElement={<Mail className="h-4 w-4" />} />
    </div>
  ),
};

export const SuccessState: Story = {
  args: {
    variant: 'success',
    defaultValue: 'john@example.com',
    id: 'success-input',
  },
  render: (args) => (
    <div className="space-y-2">
      <Label htmlFor="success-input">Email</Label>
      <Input
        {...args}
        leftElement={<Mail className="h-4 w-4" />}
        rightElement={<CheckCircle className="h-4 w-4 text-success-500" />}
      />
      <p className="text-xs text-success-500 flex items-center gap-1">
        <CheckCircle className="h-3 w-3" />
        Email is available
      </p>
    </div>
  ),
};

export const Disabled: Story = {
  args: {
    disabled: true,
    placeholder: 'This input is disabled',
  },
};

export const DisabledWithValue: Story = {
  args: {
    disabled: true,
    defaultValue: 'Read-only value',
  },
};

// ============================================================================
// With Icons
// ============================================================================

export const WithLeftIcon: Story = {
  args: {
    placeholder: 'Enter your email',
  },
  render: (args) => (
    <Input {...args} leftElement={<Mail className="h-4 w-4" />} />
  ),
};

export const WithRightIcon: Story = {
  args: {
    placeholder: 'Enter search term',
  },
  render: (args) => (
    <Input {...args} rightElement={<SearchIcon className="h-4 w-4" />} />
  ),
};

export const WithBothIcons: Story = {
  render: () => (
    <Input
      placeholder="Search users..."
      leftElement={<SearchIcon className="h-4 w-4" />}
      rightElement={
        <button
          type="button"
          className="p-0.5 rounded hover:bg-[var(--color-hover)]"
        >
          <AlertCircle className="h-4 w-4" />
        </button>
      }
    />
  ),
};

// ============================================================================
// Form Examples
// ============================================================================

export const LoginForm: Story = {
  render: () => {
    const LoginFormExample = () => {
      const [showPassword, setShowPassword] = useState(false);
      const [email, setEmail] = useState('');
      const [password, setPassword] = useState('');
      const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

      const validate = () => {
        const newErrors: typeof errors = {};
        if (!email) {
          newErrors.email = 'Email is required';
        } else if (!/\S+@\S+\.\S+/.test(email)) {
          newErrors.email = 'Please enter a valid email';
        }
        if (!password) {
          newErrors.password = 'Password is required';
        } else if (password.length < 6) {
          newErrors.password = 'Password must be at least 6 characters';
        }
        setErrors(newErrors);
      };

      return (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); validate(); }}>
          <div className="space-y-2">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              leftElement={<Mail className="h-4 w-4" />}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="login-password">Password</Label>
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              leftElement={<Lock className="h-4 w-4" />}
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="p-0.5 hover:text-[var(--color-text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              }
            />
          </div>
          <button
            type="submit"
            className="w-full py-2 px-4 bg-primary-500 text-white rounded-lg hover:bg-primary-600"
          >
            Sign In
          </button>
        </form>
      );
    };
    return <LoginFormExample />;
  },
};

// ============================================================================
// Interaction Tests
// ============================================================================

export const TypeInteraction: Story = {
  args: {
    placeholder: 'Type here...',
    id: 'type-test',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByPlaceholderText(/type here/i);

    // Input should be empty initially
    await expect(input).toHaveValue('');

    // Type in the input
    await userEvent.type(input, 'Hello, World!');

    // Input should have the typed value
    await expect(input).toHaveValue('Hello, World!');
  },
};

export const ClearInteraction: Story = {
  args: {
    defaultValue: 'Initial value',
    id: 'clear-test',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByDisplayValue(/initial value/i);

    // Clear the input
    await userEvent.clear(input);

    // Input should be empty
    await expect(input).toHaveValue('');
  },
};

export const FocusInteraction: Story = {
  args: {
    placeholder: 'Focus me',
    id: 'focus-test',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByPlaceholderText(/focus me/i);

    // Tab to focus
    await userEvent.tab();

    // Input should have focus
    await expect(input).toHaveFocus();
  },
};

export const ErrorDisplayInteraction: Story = {
  args: {
    error: 'This field is required',
    id: 'error-test',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Error message should be visible
    await expect(canvas.getByText(/this field is required/i)).toBeVisible();

    // Input should have aria-invalid
    const input = canvas.getByRole('textbox');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
  },
};
