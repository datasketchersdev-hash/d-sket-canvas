import '@/__tests__/i18nForTests';

import { fireEvent, render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import Landing from '../Landing';

const install = vi.fn();

vi.mock('@/components/landing/useLandingPlans', () => ({
  useLandingPlans: () => ({ plans: [], isLoading: true, fetchError: false }),
}));

vi.mock('@/store/authStore', () => ({
  useIsAuthenticated: () => false,
}));

vi.mock('@/hooks/usePwaInstallPrompt', () => ({
  usePwaInstallPrompt: () => ({
    canInstall: true,
    install,
  }),
}));

describe('Landing PWA install CTA', () => {
  beforeEach(() => {
    install.mockClear();
  });

  it('renders the install CTA without mobile-hiding classes when install is available', () => {
    render(
      <HelmetProvider>
        <MemoryRouter>
          <Landing />
        </MemoryRouter>
      </HelmetProvider>,
    );

    const installButton = screen.getByRole('button', { name: /앱 설치/i });

    expect(installButton.className).not.toContain('hidden');
    expect(installButton.className).not.toContain('md:inline-flex');

    fireEvent.click(installButton);

    expect(install).toHaveBeenCalledTimes(1);
  });
});
