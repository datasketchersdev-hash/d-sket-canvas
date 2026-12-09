/**
 * Test Module Utilities
 *
 * Provides utilities for creating NestJS testing modules and mocking.
 */

import { Test, TestingModule, TestingModuleBuilder } from '@nestjs/testing';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ModuleMetadata, Type, Provider } from '@nestjs/common';
import { Repository, ObjectLiteral } from 'typeorm';
import { testDatabaseConfig } from '../../src/common/config/test-database.config';

/**
 * Mock Repository Type
 */
export type MockRepository<T extends ObjectLiteral> = Partial<
  Record<keyof Repository<T>, jest.Mock>
>;

/**
 * Create a mock repository for an entity
 *
 * @returns Mock repository with common methods
 */
export function createMockRepository<T extends ObjectLiteral>(): MockRepository<T> {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    findAndCount: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    remove: jest.fn(),
    softDelete: jest.fn(),
    softRemove: jest.fn(),
    restore: jest.fn(),
    count: jest.fn(),
    exist: jest.fn(),
    query: jest.fn(),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      having: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
      getMany: jest.fn(),
      getManyAndCount: jest.fn(),
      getRawOne: jest.fn(),
      getRawMany: jest.fn(),
      execute: jest.fn(),
    })),
  };
}

/**
 * Options for creating a testing module
 */
export interface TestingModuleOptions extends ModuleMetadata {
  /** Entity classes to include TypeORM repositories for */
  entities?: Type<any>[];
  /** Use actual database instead of mocks */
  useDatabase?: boolean;
  /** Additional mock providers */
  mockProviders?: Provider[];
}

/**
 * Create a NestJS testing module with common configurations
 *
 * @param options - Module options
 * @returns TestingModuleBuilder for further customization
 *
 * @example
 * ```typescript
 * const module = await createTestingModule({
 *   imports: [UserModule],
 *   entities: [User],
 * }).compile();
 * ```
 */
export function createTestingModule(options: TestingModuleOptions): TestingModuleBuilder {
  const {
    entities = [],
    useDatabase = false,
    mockProviders = [],
    imports = [],
    controllers = [],
    providers = [],
    exports = [],
  } = options;

  const moduleBuilder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        envFilePath: '.env.test',
      }),
      ...(useDatabase
        ? [
            TypeOrmModule.forRoot({
              ...testDatabaseConfig,
              autoLoadEntities: true,
            }),
            TypeOrmModule.forFeature(entities),
          ]
        : []),
      ...imports,
    ],
    controllers,
    providers: [
      ...providers,
      ...mockProviders,
      // Add mock repositories for entities if not using database
      ...(!useDatabase
        ? entities.map(entity => ({
            provide: getRepositoryToken(entity),
            useValue: createMockRepository(),
          }))
        : []),
    ],
    exports,
  });

  return moduleBuilder;
}

/**
 * Create a testing module with database support
 *
 * @param options - Module options
 * @returns Compiled TestingModule
 */
export async function createTestingModuleWithDb(
  options: Omit<TestingModuleOptions, 'useDatabase'>,
): Promise<TestingModule> {
  return createTestingModule({
    ...options,
    useDatabase: true,
  }).compile();
}

/**
 * Create a testing module with mocked dependencies
 *
 * @param options - Module options
 * @returns Compiled TestingModule
 */
export async function createMockedTestingModule(
  options: Omit<TestingModuleOptions, 'useDatabase'>,
): Promise<TestingModule> {
  return createTestingModule({
    ...options,
    useDatabase: false,
  }).compile();
}

/**
 * Mock ConfigService with default values
 */
export function createMockConfigService(
  overrides: Record<string, any> = {},
): Partial<ConfigService> {
  const defaultConfig: Record<string, any> = {
    'database.host': 'localhost',
    'database.port': 5432,
    'database.name': 'test',
    'jwt.secret': 'test-secret',
    'jwt.expiresIn': '1h',
    'redis.host': 'localhost',
    'redis.port': 6379,
    nodeEnv: 'test',
    ...overrides,
  };

  return {
    get: jest.fn((key: string, defaultValue?: any) => {
      return defaultConfig[key] ?? defaultValue;
    }),
    getOrThrow: jest.fn((key: string) => {
      if (!(key in defaultConfig)) {
        throw new Error(`Configuration key "${key}" does not exist`);
      }
      return defaultConfig[key];
    }),
  };
}

/**
 * Create a mock service with all methods as jest mocks
 *
 * @param methods - Method names to mock
 * @returns Mock service object
 */
export function createMockService<T>(methods: (keyof T)[]): Record<keyof T, jest.Mock> {
  const mock: Record<string, jest.Mock> = {};
  for (const method of methods) {
    mock[method as string] = jest.fn();
  }
  return mock as Record<keyof T, jest.Mock>;
}

/**
 * Setup mock repository with predefined return values
 *
 * @param repository - Mock repository
 * @param setup - Setup configuration
 */
export function setupMockRepository<T extends ObjectLiteral>(
  repository: MockRepository<T>,
  setup: {
    findOneReturn?: T | null;
    findReturn?: T[];
    saveReturn?: T;
    createReturn?: T;
    countReturn?: number;
  },
): void {
  if (setup.findOneReturn !== undefined) {
    repository.findOne?.mockResolvedValue(setup.findOneReturn);
    repository.findOneBy?.mockResolvedValue(setup.findOneReturn);
  }
  if (setup.findReturn !== undefined) {
    repository.find?.mockResolvedValue(setup.findReturn);
    repository.findAndCount?.mockResolvedValue([setup.findReturn, setup.findReturn.length]);
  }
  if (setup.saveReturn !== undefined) {
    repository.save?.mockResolvedValue(setup.saveReturn);
  }
  if (setup.createReturn !== undefined) {
    repository.create?.mockReturnValue(setup.createReturn);
  }
  if (setup.countReturn !== undefined) {
    repository.count?.mockResolvedValue(setup.countReturn);
  }
}

/**
 * Create a spy on a service method
 */
export function spyOnService<T extends object>(service: T, method: keyof T): jest.SpyInstance {
  return jest.spyOn(service, method as any);
}

/**
 * Provider override helper
 *
 * @param token - Provider token to override
 * @param mockValue - Mock implementation
 * @returns Provider definition
 */
export function mockProvider<T>(token: Type<T> | string | symbol, mockValue: Partial<T>): Provider {
  return {
    provide: token,
    useValue: mockValue,
  };
}

/**
 * Factory provider override helper
 *
 * @param token - Provider token to override
 * @param factory - Factory function
 * @returns Provider definition
 */
export function mockProviderFactory<T>(
  token: Type<T> | string | symbol,
  factory: () => Partial<T>,
): Provider {
  return {
    provide: token,
    useFactory: factory,
  };
}

/**
 * Class provider override helper
 *
 * @param token - Provider token to override
 * @param MockClass - Mock class implementation
 * @returns Provider definition
 */
export function mockProviderClass<T>(
  token: Type<T> | string | symbol,
  MockClass: Type<any>,
): Provider {
  return {
    provide: token,
    useClass: MockClass,
  };
}

/**
 * Get a provider from a testing module
 */
export function getProvider<T>(module: TestingModule, token: Type<T> | string | symbol): T {
  return module.get<T>(token);
}

/**
 * Get a repository from a testing module
 */
export function getRepositoryFromModule<T extends ObjectLiteral>(
  module: TestingModule,
  entity: Type<T>,
): Repository<T> | MockRepository<T> {
  return module.get(getRepositoryToken(entity));
}

export default {
  createMockRepository,
  createTestingModule,
  createTestingModuleWithDb,
  createMockedTestingModule,
  createMockConfigService,
  createMockService,
  setupMockRepository,
  spyOnService,
  mockProvider,
  mockProviderFactory,
  mockProviderClass,
  getProvider,
  getRepositoryFromModule,
};
