import { parseRedisUrl } from './redis-url.util';

export interface AppConfiguration {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  database: DatabaseConfiguration;
  redis: RedisConfiguration;
  jwt: JwtConfiguration;
  oauth: OAuthConfiguration;
  frontendUrl: string;
  cors: CorsConfiguration;
  logging: LoggingConfiguration;
  throttle: ThrottleConfiguration;
  ai: AiConfiguration;
  channelTalk: ChannelTalkConfiguration;
}

export interface GoogleOAuthConfiguration {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
}

export interface GitHubOAuthConfiguration {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
}

export interface OAuthConfiguration {
  google: GoogleOAuthConfiguration;
  github: GitHubOAuthConfiguration;
}

export interface DatabaseConfiguration {
  url?: string;
  host: string;
  port: number;
  name: string;
  user: string;
  password: string;
  ssl: boolean;
  synchronize: boolean;
  logging: boolean;
}

export interface RedisConfiguration {
  host: string;
  port: number;
  password: string;
  db: number;
}

export interface JwtConfiguration {
  secret: string;
  expiresIn: string;
  refreshSecret: string;
  refreshExpiresIn: string;
}

export interface CorsConfiguration {
  origins: string[];
}

export interface LoggingConfiguration {
  level: string;
}

export interface ThrottleConfiguration {
  ttl: number;
  limit: number;
}

export interface AiConfiguration {
  proMonthlyCap: number;
}

export interface ChannelTalkConfiguration {
  apiSecret: string;
  secretKey: string;
  channelId: string;
}

/**
 * Weak secret patterns that should not be used in production
 */
const WEAK_SECRET_PATTERNS = [
  'default-secret',
  'secret',
  'password',
  'changeme',
  '123456',
  'qwerty',
  'admin',
  'test',
  'example',
  'sample',
  'demo',
];

/**
 * Validate JWT secret strength (#329)
 *
 * Requirements enforced:
 *  - Non-empty
 *  - Minimum 32 characters
 *  - No known-weak patterns (production only)
 *  - At least 2 distinct character classes (production only)
 *
 * #433: In non-production environments only the empty-string and minimum-length
 * checks run as warnings. Weak-pattern and diversity checks are skipped in dev/test
 * to avoid noisy startup warnings from the default dev secrets.
 */
function validateJwtSecret(secret: string, secretName: string, isProduction: boolean): void {
  const fail = (msg: string): void => {
    if (isProduction) {
      throw new Error(msg);
    } else {
      console.warn(`[CONFIG WARN] ${msg}`);
    }
  };

  // Check for empty string (always enforced)
  if (!secret || secret.trim().length === 0) {
    fail(`${secretName} must not be empty. Please provide a strong secret value.`);
    return;
  }

  // Check minimum length — warn in dev, throw in production
  if (secret.length < 32) {
    fail(
      `${secretName} must be at least 32 characters long (current: ${secret.length}). ` +
        'Use a cryptographically secure random string.',
    );
  }

  // Production-only: reject known-weak patterns and low character diversity
  if (isProduction) {
    const lowerSecret = secret.toLowerCase();
    const weakPattern = WEAK_SECRET_PATTERNS.find(pattern => lowerSecret.includes(pattern));
    if (weakPattern) {
      throw new Error(
        `${secretName} contains weak pattern "${weakPattern}". ` +
          'Please use a cryptographically secure random string.',
      );
    }

    const hasLetters = /[a-zA-Z]/.test(secret);
    const hasDigits = /[0-9]/.test(secret);
    const hasSymbols = /[^a-zA-Z0-9]/.test(secret);
    const charClasses = [hasLetters, hasDigits, hasSymbols].filter(Boolean).length;
    if (charClasses < 2) {
      throw new Error(
        `${secretName} lacks character diversity (needs letters + digits or symbols). ` +
          'Use a cryptographically secure random string.',
      );
    }
  }
}

/**
 * Validate required environment variables (#329)
 *
 * In production:  missing secrets throw hard errors; weak secrets throw.
 * In other envs:  weak secrets emit console warnings (allows dev startup).
 */
function validateProductionSecrets(): void {
  const nodeEnv = process.env.NODE_ENV;
  const isProduction = nodeEnv === 'production';

  if (isProduction) {
    const requiredSecrets = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'DATABASE_PASSWORD'];
    const missingSecrets = requiredSecrets.filter(key => !process.env[key]);

    if (missingSecrets.length > 0) {
      throw new Error(
        `Missing required environment variables in production: ${missingSecrets.join(', ')}. ` +
          'Please set these variables before starting the application.',
      );
    }
  }

  // Validate JWT secrets in all environments (hard error in prod, warning otherwise)
  if (process.env.JWT_SECRET) {
    validateJwtSecret(process.env.JWT_SECRET, 'JWT_SECRET', isProduction);
  }
  if (process.env.JWT_REFRESH_SECRET) {
    validateJwtSecret(process.env.JWT_REFRESH_SECRET, 'JWT_REFRESH_SECRET', isProduction);
  }
}

/**
 * Parse CORS origins with proper validation
 */
function parseCorsOrigins(originsEnv: string | undefined): string[] {
  const defaultOrigins = ['http://localhost:3001', 'http://localhost:5173'];

  if (!originsEnv) {
    return defaultOrigins;
  }

  return originsEnv
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => {
      if (!origin) return false;
      // Basic URL validation
      try {
        new URL(origin);
        return true;
      } catch {
        console.warn(`Invalid CORS origin ignored: ${origin}`);
        return false;
      }
    });
}

export default (): AppConfiguration => {
  // Validate secrets in production
  validateProductionSecrets();

  const nodeEnv = process.env.NODE_ENV || 'development';
  const isDev = nodeEnv === 'development';
  const isTestEnv = nodeEnv === 'test';
  const testPrefix = isTestEnv ? 'TEST_' : '';

  const testAwareEnv = (key: string): string | undefined => {
    return process.env[`${testPrefix}${key}`] ?? process.env[key];
  };

  const redisUrl = parseRedisUrl(testAwareEnv('REDIS_URL'));

  return {
    nodeEnv,
    port: parseInt(process.env.PORT || '3000', 10),
    apiPrefix: process.env.API_PREFIX || 'api/v1',

    database: {
      ...(testAwareEnv('DATABASE_URL') && testAwareEnv('DATABASE_URL')!.length > 0
        ? { url: testAwareEnv('DATABASE_URL') }
        : {}),
      host: testAwareEnv('DATABASE_HOST') || 'localhost',
      port: parseInt(testAwareEnv('DATABASE_PORT') || '5432', 10),
      name: testAwareEnv('DATABASE_NAME') || 'dsket_canvas',
      user: testAwareEnv('DATABASE_USER') || 'postgres',
      password: testAwareEnv('DATABASE_PASSWORD') || (isDev ? '' : ''),
      ssl: process.env.DATABASE_SSL === 'true',
      synchronize: process.env.DATABASE_SYNCHRONIZE === 'true',
      logging: process.env.DATABASE_LOGGING === 'true',
    },

    redis: {
      host: testAwareEnv('REDIS_HOST') || redisUrl.host || 'localhost',
      port: parseInt(testAwareEnv('REDIS_PORT') || String(redisUrl.port || 6379), 10),
      password: testAwareEnv('REDIS_PASSWORD') || redisUrl.password || '',
      db: parseInt(testAwareEnv('REDIS_DB') || String(redisUrl.db || 0), 10),
    },

    jwt: {
      secret: process.env.JWT_SECRET || (isDev ? 'dev-secret-not-for-production' : ''),
      expiresIn: process.env.JWT_EXPIRES_IN || '1h',
      refreshSecret:
        process.env.JWT_REFRESH_SECRET || (isDev ? 'dev-refresh-secret-not-for-production' : ''),
      refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    },

    oauth: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID || '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
        callbackUrl:
          process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/api/v1/auth/google/callback',
      },
      github: {
        clientId: process.env.GITHUB_CLIENT_ID || '',
        clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
        callbackUrl:
          process.env.GITHUB_CALLBACK_URL || 'http://localhost:3000/api/v1/auth/github/callback',
      },
    },

    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',

    cors: {
      origins: parseCorsOrigins(process.env.CORS_ORIGINS),
    },

    logging: {
      level: process.env.LOG_LEVEL || 'debug',
    },

    throttle: {
      ttl: parseInt(process.env.THROTTLE_TTL || '60', 10),
      limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
    },

    ai: {
      // Monthly AI request cap per plan. Enterprise = -1 (unlimited).
      proMonthlyCap: parseInt(process.env.PRO_AI_MONTHLY_CAP || '50', 10),
    },

    channelTalk: {
      // X-Access-Token for calling Channel Talk Open API
      apiSecret: process.env.CHANNEL_TALK_API_SECRET || '',
      // Webhook signing secret for verifying incoming webhooks (HMAC-SHA256)
      secretKey: process.env.CHANNEL_TALK_SECRET_KEY || '',
      // Channel ID used for team assignment in escalation
      channelId: process.env.CHANNEL_TALK_CHANNEL_ID || '',
    },

  };
};
