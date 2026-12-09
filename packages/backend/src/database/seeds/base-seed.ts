/**
 * Base Seed Class
 *
 * Abstract base class for all seed scripts.
 * Provides transaction support, logging, and common utilities.
 */

import { DataSource, EntityManager } from 'typeorm';

/**
 * Seed execution result
 */
export interface SeedResult {
  /** Name of the seed */
  name: string;
  /** Whether the seed was successful */
  success: boolean;
  /** Number of records created */
  recordsCreated: number;
  /** Execution time in milliseconds */
  duration: number;
  /** Error message if failed */
  error?: string;
}

/**
 * Seed options
 */
export interface SeedOptions {
  /** Run in dry-run mode (no actual changes) */
  dryRun?: boolean;
  /** Force re-seeding even if data exists */
  force?: boolean;
  /** Verbose logging */
  verbose?: boolean;
}

/**
 * Logger interface for seed operations
 */
export interface SeedLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  debug(message: string): void;
}

/**
 * Default console logger
 */
const defaultLogger: SeedLogger = {
  info: (message: string) => console.log(`[INFO] ${message}`),
  warn: (message: string) => console.warn(`[WARN] ${message}`),
  error: (message: string) => console.error(`[ERROR] ${message}`),
  debug: (message: string) => console.debug(`[DEBUG] ${message}`),
};

/**
 * Abstract Base Seed Class
 *
 * All seed scripts should extend this class and implement the `run` method.
 *
 * @example
 * ```typescript
 * export class UserSeed extends BaseSeed {
 *   name = 'UserSeed';
 *
 *   async run(manager: EntityManager): Promise<number> {
 *     const user = manager.create(User, { ... });
 *     await manager.save(user);
 *     return 1;
 *   }
 * }
 * ```
 */
export abstract class BaseSeed {
  /** Seed name for logging and identification */
  abstract readonly name: string;

  /** Dependencies - other seeds that must run before this one */
  readonly dependencies: string[] = [];

  protected logger: SeedLogger;
  protected options: SeedOptions;

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    this.logger = logger ?? defaultLogger;
    this.options = options ?? {};
  }

  /**
   * Run the seed operation
   *
   * @param manager - TypeORM EntityManager for database operations
   * @returns Number of records created
   */
  abstract run(manager: EntityManager): Promise<number>;

  /**
   * Check if the seed should be skipped
   *
   * Override this method to add custom skip logic
   *
   * @param manager - TypeORM EntityManager
   * @returns true if seed should be skipped
   */
  async shouldSkip(_manager: EntityManager): Promise<boolean> {
    return false;
  }

  /**
   * Clean up data created by this seed
   *
   * Override to implement custom cleanup logic
   *
   * @param manager - TypeORM EntityManager
   */
  async cleanup(_manager: EntityManager): Promise<void> {
    // Override in subclass if needed
  }

  /**
   * Execute the seed with transaction support
   *
   * @param dataSource - TypeORM DataSource
   * @returns Seed execution result
   */
  async execute(dataSource: DataSource): Promise<SeedResult> {
    const startTime = Date.now();
    const queryRunner = dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const manager = queryRunner.manager;

      // Check if should skip
      if (!this.options.force && (await this.shouldSkip(manager))) {
        this.logger.info(`Skipping ${this.name} - data already exists`);
        await queryRunner.commitTransaction();
        return {
          name: this.name,
          success: true,
          recordsCreated: 0,
          duration: Date.now() - startTime,
        };
      }

      // Dry run mode
      if (this.options.dryRun) {
        this.logger.info(`[DRY RUN] Would run ${this.name}`);
        await queryRunner.rollbackTransaction();
        return {
          name: this.name,
          success: true,
          recordsCreated: 0,
          duration: Date.now() - startTime,
        };
      }

      // Run the seed
      this.logger.info(`Running ${this.name}...`);
      const recordsCreated = await this.run(manager);

      await queryRunner.commitTransaction();

      this.logger.info(`${this.name} completed: ${recordsCreated} records created`);

      return {
        name: this.name,
        success: true,
        recordsCreated,
        duration: Date.now() - startTime,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();

      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`${this.name} failed: ${errorMessage}`);

      return {
        name: this.name,
        success: false,
        recordsCreated: 0,
        duration: Date.now() - startTime,
        error: errorMessage,
      };
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Execute cleanup with transaction support
   *
   * @param dataSource - TypeORM DataSource
   */
  async executeCleanup(dataSource: DataSource): Promise<void> {
    const queryRunner = dataSource.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      this.logger.info(`Cleaning up ${this.name}...`);
      await this.cleanup(queryRunner.manager);
      await queryRunner.commitTransaction();
      this.logger.info(`${this.name} cleanup completed`);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`${this.name} cleanup failed: ${errorMessage}`);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Log a message if verbose mode is enabled
   */
  protected verbose(message: string): void {
    if (this.options.verbose) {
      this.logger.debug(message);
    }
  }

  /**
   * Create a progress logger for batch operations
   */
  protected createProgressLogger(total: number, interval: number = 100) {
    let count = 0;
    return {
      increment: () => {
        count++;
        if (count % interval === 0 || count === total) {
          this.logger.info(`  Progress: ${count}/${total}`);
        }
      },
      getCount: () => count,
    };
  }
}

/**
 * Seed registry for managing seed dependencies and execution order
 */
export class SeedRegistry {
  private seeds: Map<string, BaseSeed> = new Map();

  /**
   * Register a seed
   */
  register(seed: BaseSeed): void {
    this.seeds.set(seed.name, seed);
  }

  /**
   * Get a seed by name
   */
  get(name: string): BaseSeed | undefined {
    return this.seeds.get(name);
  }

  /**
   * Get all registered seeds
   */
  getAll(): BaseSeed[] {
    return Array.from(this.seeds.values());
  }

  /**
   * Get seeds in dependency order
   */
  getInOrder(): BaseSeed[] {
    const ordered: BaseSeed[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (seed: BaseSeed) => {
      if (visited.has(seed.name)) return;
      if (visiting.has(seed.name)) {
        throw new Error(`Circular dependency detected: ${seed.name}`);
      }

      visiting.add(seed.name);

      for (const depName of seed.dependencies) {
        const dep = this.seeds.get(depName);
        if (!dep) {
          throw new Error(`Missing dependency: ${depName} required by ${seed.name}`);
        }
        visit(dep);
      }

      visiting.delete(seed.name);
      visited.add(seed.name);
      ordered.push(seed);
    };

    for (const seed of this.seeds.values()) {
      visit(seed);
    }

    return ordered;
  }
}

export default BaseSeed;
