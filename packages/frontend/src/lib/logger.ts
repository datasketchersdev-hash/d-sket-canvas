/**
 * Frontend Logger Utility
 *
 * Environment-aware logging with namespace support.
 * In production, only errors are logged. In development, all levels are enabled.
 */

/* eslint-disable no-console */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LoggerConfig {
  level: LogLevel;
  enabled: boolean;
  prefix?: string;
}

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

/**
 * Global logger configuration
 */
const globalConfig: LoggerConfig = {
  level: import.meta.env.DEV ? 'debug' : 'error',
  enabled: true,
  prefix: '[D-Sket]',
};

/**
 * Check if logging is enabled for a given level
 */
function shouldLog(level: LogLevel): boolean {
  if (!globalConfig.enabled) return false;
  return LOG_LEVELS[level] >= LOG_LEVELS[globalConfig.level];
}

/**
 * Format log message with timestamp and namespace
 */
function formatMessage(namespace: string, message: string): string {
  const isoString = new Date().toISOString();
  const timestamp = isoString.split('T')[1]?.slice(0, -1) ?? isoString;
  return `${globalConfig.prefix} [${timestamp}] [${namespace}] ${message}`;
}

/**
 * Create a namespaced logger
 */
export function createLogger(namespace: string) {
  return {
    debug(message: string, ...args: unknown[]): void {
      if (shouldLog('debug')) {
        console.debug(formatMessage(namespace, message), ...args);
      }
    },

    info(message: string, ...args: unknown[]): void {
      if (shouldLog('info')) {
        console.info(formatMessage(namespace, message), ...args);
      }
    },

    warn(message: string, ...args: unknown[]): void {
      if (shouldLog('warn')) {
        console.warn(formatMessage(namespace, message), ...args);
      }
    },

    error(message: string, ...args: unknown[]): void {
      if (shouldLog('error')) {
        console.error(formatMessage(namespace, message), ...args);
      }
    },
  };
}

/**
 * Configure global logger settings
 */
export function configureLogger(config: Partial<LoggerConfig>): void {
  Object.assign(globalConfig, config);
}

/**
 * Default logger instance
 */
export const logger = createLogger('App');

/**
 * Pre-configured loggers for common namespaces
 */
export const loggers = {
  editor: createLogger('Editor'),
  canvas: createLogger('Canvas'),
  websocket: createLogger('WebSocket'),
  ai: createLogger('AI'),
  auth: createLogger('Auth'),
  api: createLogger('API'),
  store: createLogger('Store'),
  performance: createLogger('Performance'),
  /** #1136 Meeting lifecycle (start/end/STT) — visible in prod for support diagnostics */
  meeting: createLogger('Meeting'),
};

export default logger;
