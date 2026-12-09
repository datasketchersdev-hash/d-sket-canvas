import { describe, expect, it, vi } from 'vitest';

describe('frontend Sentry wrapper', () => {
  it('is a no-op before Sentry is initialized', async () => {
    vi.resetModules();
    const { reportReactError } = await import('../sentry');

    expect(() => reportReactError(new Error('boom'), { componentStack: 'stack' })).not.toThrow();
  });

  it('captures React errors with componentStack when initialized', async () => {
    vi.resetModules();
    const { reportReactError, setSentryInstance } = await import('../sentry');
    const captureException = vi.fn();
    const error = new Error('render failed');

    setSentryInstance({ captureException } as never);
    reportReactError(error, { componentStack: '\n    at CanvasNode' });

    expect(captureException).toHaveBeenCalledWith(error, {
      extra: {
        componentStack: '\n    at CanvasNode',
      },
    });
  });

  it('uses an explicit fallback when React omits componentStack', async () => {
    vi.resetModules();
    const { reportReactError, setSentryInstance } = await import('../sentry');
    const captureException = vi.fn();

    setSentryInstance({ captureException } as never);
    reportReactError('raw render failure', { componentStack: null });

    expect(captureException).toHaveBeenCalledWith('raw render failure', {
      extra: {
        componentStack: '(unavailable)',
      },
    });
  });
});
