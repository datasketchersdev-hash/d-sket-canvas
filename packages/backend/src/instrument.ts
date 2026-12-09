/**
 * Sentry Instrumentation (#90)
 *
 * Must be imported BEFORE any other modules in main.ts.
 * Initializes Sentry for NestJS error tracking.
 *
 * Environment: SENTRY_DSN_BACKEND (empty = disabled)
 */

import * as Sentry from '@sentry/nestjs';
import { Logger } from '@nestjs/common';

const logger = new Logger('Sentry');
const dsn = process.env.SENTRY_DSN_BACKEND;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? 'development',
    release: process.env.APP_VERSION ?? 'dev',

    sendDefaultPii: false,
    skipOpenTelemetrySetup: true,
    defaultIntegrations: false,

    // Filter out expected errors
    beforeSend(event) {
      // Don't send 4xx client errors
      const status = event.contexts?.response?.status_code;
      if (typeof status === 'number' && status >= 400 && status < 500) {
        return null;
      }
      return {
        type: event.type,
        event_id: event.event_id,
        timestamp: event.timestamp,
        platform: event.platform,
        environment: event.environment,
        release: event.release,
        message: 'Unhandled server error',
        level: 'error',
      };
    },
  });

  logger.log('Backend initialized');
} else {
  logger.log('Backend disabled (SENTRY_DSN_BACKEND not set)');
}
