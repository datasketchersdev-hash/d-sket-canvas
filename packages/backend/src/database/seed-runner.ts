#!/usr/bin/env ts-node
/**
 * Seed Runner CLI
 *
 * Command-line interface for running database seed scripts.
 *
 * Usage:
 *   pnpm seed                    # Run all seeds
 *   pnpm seed -- --fresh         # Drop schema and recreate
 *   pnpm seed -- --only=users    # Run specific seeds
 *   pnpm seed -- --dry-run       # Preview without changes
 *   pnpm seed -- --verbose       # Detailed logging
 *   pnpm seed -- --env=test      # Target specific environment
 */

import { DataSource, DataSourceOptions } from 'typeorm';
import { config } from 'dotenv';
import { BaseSeed, SeedResult, SeedOptions, SeedLogger } from './seeds/base-seed';
import { UserSeed } from './seeds/user.seed';
import { WorkspaceSeed } from './seeds/workspace.seed';
import { CanvasSeed } from './seeds/canvas.seed';
import { TemplateSeed } from './seeds/template.seed';
import { TestAccountsSeed } from './seeds/test-accounts.seed';

const SCHEMA_SYNC_ALLOWED_ENVS = new Set(['development', 'dev', 'test']);

function shouldAllowSchemaSync(env: string): boolean {
  return SCHEMA_SYNC_ALLOWED_ENVS.has(env);
}

/**
 * CLI Options
 */
interface CliOptions {
  /** Drop schema and recreate before seeding */
  fresh: boolean;
  /** Only run specific seeds (comma-separated) */
  only: string[];
  /** Run in dry-run mode */
  dryRun: boolean;
  /** Verbose logging */
  verbose: boolean;
  /** Target environment (dev, test, staging, production) */
  env: string;
  /** Show help */
  help: boolean;
  /** Force re-seeding */
  force: boolean;
}

/**
 * Parse command line arguments
 */
function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = {
    fresh: false,
    only: [],
    dryRun: false,
    verbose: false,
    env: process.env.NODE_ENV || 'development',
    help: false,
    force: false,
  };

  for (const arg of args) {
    if (arg === '--fresh' || arg === '-f') {
      options.fresh = true;
    } else if (arg === '--dry-run' || arg === '-d') {
      options.dryRun = true;
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg.startsWith('--only=')) {
      options.only = (arg.split('=')[1] ?? '').split(',').map(s => s.trim());
    } else if (arg.startsWith('--env=')) {
      options.env = arg.split('=')[1] ?? options.env;
    }
  }

  return options;
}

/**
 * Print help message
 */
function printHelp(): void {
  console.log(`
D-Sket Canvas Seed Runner

Usage: pnpm seed [options]

Options:
  --fresh, -f       Drop schema and recreate before seeding
  --only=<seeds>    Only run specific seeds (comma-separated)
                    Available: users, workspaces, canvases, templates
  --dry-run, -d     Preview changes without modifying database
  --verbose, -v     Enable verbose logging
  --force           Force re-seeding even if data exists
  --env=<env>       Target environment (dev, test, staging, production)
  --help, -h        Show this help message

Examples:
  pnpm seed
  pnpm seed -- --fresh
  pnpm seed -- --only=users,workspaces
  pnpm seed -- --dry-run --verbose
  pnpm seed -- --env=test
`);
}

/**
 * Create logger with optional verbose mode
 */
function createLogger(verbose: boolean): SeedLogger {
  return {
    info: (message: string) => console.log(`\x1b[32m[INFO]\x1b[0m ${message}`),
    warn: (message: string) => console.warn(`\x1b[33m[WARN]\x1b[0m ${message}`),
    error: (message: string) => console.error(`\x1b[31m[ERROR]\x1b[0m ${message}`),
    debug: (message: string) => {
      if (verbose) {
        console.log(`\x1b[36m[DEBUG]\x1b[0m ${message}`);
      }
    },
  };
}

/**
 * Get database configuration based on environment
 */
function getDatabaseConfig(env: string): DataSourceOptions {
  // Load environment-specific config
  if (env === 'test') {
    config({ path: '.env.test' });
  } else {
    config();
  }

  const isTest = env === 'test';

  return {
    type: 'postgres',
    host: isTest
      ? process.env.TEST_DATABASE_HOST || 'localhost'
      : process.env.DATABASE_HOST || 'localhost',
    port: parseInt(
      isTest ? process.env.TEST_DATABASE_PORT || '5433' : process.env.DATABASE_PORT || '5432',
      10,
    ),
    username: isTest
      ? process.env.TEST_DATABASE_USER || 'test'
      : process.env.DATABASE_USER || 'postgres',
    password: isTest
      ? process.env.TEST_DATABASE_PASSWORD || 'test'
      : process.env.DATABASE_PASSWORD || '',
    database: isTest
      ? process.env.TEST_DATABASE_NAME || 'dsket_test'
      : process.env.DATABASE_NAME || 'dsket_canvas',
    entities: [__dirname + '/../entities/**/*.entity{.ts,.js}'],
    synchronize: shouldAllowSchemaSync(env),
    logging: env === 'development',
  };
}

/**
 * Map seed name to class
 */
function getSeedByName(name: string, logger: SeedLogger, options: SeedOptions): BaseSeed | null {
  const seedMap: Record<string, new (logger?: SeedLogger, options?: SeedOptions) => BaseSeed> = {
    users: UserSeed,
    user: UserSeed,
    workspaces: WorkspaceSeed,
    workspace: WorkspaceSeed,
    canvases: CanvasSeed,
    canvas: CanvasSeed,
    templates: TemplateSeed,
    template: TemplateSeed,
    'test-accounts': TestAccountsSeed,
    'test-account': TestAccountsSeed,
    testaccounts: TestAccountsSeed,
  };

  const SeedClass = seedMap[name.toLowerCase()];
  if (!SeedClass) {
    return null;
  }

  return new SeedClass(logger, options);
}

/**
 * Get all seeds in dependency order
 */
function getAllSeeds(logger: SeedLogger, options: SeedOptions): BaseSeed[] {
  return [
    new UserSeed(logger, options),
    new WorkspaceSeed(logger, options),
    new CanvasSeed(logger, options),
    new TemplateSeed(logger, options),
  ];
}

/**
 * Main seed runner
 */
async function main(): Promise<void> {
  const options = parseArgs();

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  const logger = createLogger(options.verbose);
  const seedOptions: SeedOptions = {
    dryRun: options.dryRun,
    verbose: options.verbose,
    force: options.force,
  };

  console.log('\n========================================');
  console.log('  D-Sket Canvas Database Seeder');
  console.log('========================================\n');

  logger.info(`Environment: ${options.env}`);
  logger.info(
    `Options: ${JSON.stringify({ ...options, only: options.only.length > 0 ? options.only : 'all' })}`,
  );

  // Initialize database connection
  const dbConfig = getDatabaseConfig(options.env);
  const dataSource = new DataSource(dbConfig);

  try {
    logger.info('Connecting to database...');
    await dataSource.initialize();
    logger.info('Database connected successfully');

    // Handle --fresh flag
    if (options.fresh) {
      if (options.fresh && !shouldAllowSchemaSync(options.env)) {
        throw new Error(
          `Refusing --fresh for ${options.env}; schema drop/synchronize is allowed only for development or test seeding.`,
        );
      }

      logger.warn('Fresh mode: Dropping and recreating schema...');
      if (!options.dryRun) {
        await dataSource.dropDatabase();
        await dataSource.synchronize();
        logger.info('Schema recreated');
      } else {
        logger.info('[DRY RUN] Would drop and recreate schema');
      }
    }

    // Get seeds to run
    let seeds: BaseSeed[];
    if (options.only.length > 0) {
      seeds = [];
      for (const name of options.only) {
        const seed = getSeedByName(name, logger, seedOptions);
        if (seed) {
          seeds.push(seed);
        } else {
          logger.warn(`Unknown seed: ${name}`);
        }
      }
    } else {
      seeds = getAllSeeds(logger, seedOptions);
    }

    if (seeds.length === 0) {
      logger.warn('No seeds to run');
      process.exit(0);
    }

    // Run seeds
    const results: SeedResult[] = [];
    console.log('\n');

    for (const seed of seeds) {
      const result = await seed.execute(dataSource);
      results.push(result);
    }

    // Print summary
    console.log('\n========================================');
    console.log('  Seed Summary');
    console.log('========================================\n');

    let totalRecords = 0;
    let totalDuration = 0;
    let failed = 0;

    for (const result of results) {
      const status = result.success ? '\x1b[32m[OK]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
      console.log(
        `${status} ${result.name}: ${result.recordsCreated} records (${result.duration}ms)`,
      );
      if (result.error) {
        console.log(`     Error: ${result.error}`);
      }
      totalRecords += result.recordsCreated;
      totalDuration += result.duration;
      if (!result.success) failed++;
    }

    console.log('\n----------------------------------------');
    console.log(`Total: ${totalRecords} records in ${totalDuration}ms`);
    console.log(
      `Status: ${failed === 0 ? '\x1b[32mSuccess\x1b[0m' : `\x1b[31m${failed} failed\x1b[0m`}`,
    );
    console.log('');

    process.exit(failed > 0 ? 1 : 0);
  } catch (error) {
    logger.error(`Fatal error: ${error}`);
    process.exit(1);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

// Run the main function
main().catch(error => {
  console.error('Unhandled error:', error);
  process.exit(1);
});
