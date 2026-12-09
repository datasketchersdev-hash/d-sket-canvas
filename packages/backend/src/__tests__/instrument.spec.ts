import type { Event } from '@sentry/nestjs';

const init = jest.fn();

jest.mock('@sentry/nestjs', () => ({
  init,
}));

describe('backend Sentry instrumentation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    init.mockClear();
    process.env = { ...originalEnv };
    delete process.env.SENTRY_DSN_BACKEND;
    delete process.env.APP_VERSION;
    process.env.NODE_ENV = 'test';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('does not initialize Sentry when SENTRY_DSN_BACKEND is absent', async () => {
    await import('../instrument');

    expect(init).not.toHaveBeenCalled();
  });

  it('drops 4xx events and sends only basic diagnostics for server errors', async () => {
    process.env.SENTRY_DSN_BACKEND = 'https://backend-dsn.example/1';
    process.env.NODE_ENV = 'production';
    process.env.APP_VERSION = '2026.05.12';

    await import('../instrument');

    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://backend-dsn.example/1',
        environment: 'production',
        release: '2026.05.12',
        sendDefaultPii: false,
        defaultIntegrations: false,
        beforeSend: expect.any(Function),
      }),
    );

    const beforeSend = init.mock.calls[0][0].beforeSend as (event: Event) => Event | null;
    const clientError = { contexts: { response: { status_code: 404 } } } as Event;
    const serverError: Event = {
      event_id: 'synthetic-event',
      environment: 'production',
      release: '2026.05.12',
      message: 'A sensitive request failed',
      user: { email: 'synthetic@example.test' },
      request: { url: 'https://canvas.example.test/share/example', data: 'private content' },
      contexts: { response: { status_code: 500 } },
    };

    expect(beforeSend(clientError)).toBeNull();
    expect(beforeSend(serverError)).toEqual({
      event_id: 'synthetic-event',
      environment: 'production',
      release: '2026.05.12',
      message: 'Unhandled server error',
      level: 'error',
    });
  });
});
