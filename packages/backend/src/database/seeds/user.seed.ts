/**
 * User Seed
 *
 * Creates initial users including admin and test users with various roles.
 */

import { EntityManager } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { BaseSeed, SeedLogger, SeedOptions } from './base-seed';
import { User, AuthProvider } from '../../entities';

/**
 * Predefined test users
 */
interface TestUserConfig {
  email: string;
  name: string;
  password: string;
  credits: number;
  role: 'admin' | 'owner' | 'editor' | 'viewer';
  emailVerified: boolean;
}

const TEST_USERS: TestUserConfig[] = [
  {
    email: 'admin@dsket.io',
    name: 'Admin User',
    password: 'AdminPassword123!',
    credits: 100000,
    role: 'admin',
    emailVerified: true,
  },
  {
    email: 'owner@example.com',
    name: 'Owner User',
    password: 'OwnerPassword123!',
    credits: 10000,
    role: 'owner',
    emailVerified: true,
  },
  {
    email: 'editor@example.com',
    name: 'Editor User',
    password: 'EditorPassword123!',
    credits: 1000,
    role: 'editor',
    emailVerified: true,
  },
  {
    email: 'viewer@example.com',
    name: 'Viewer User',
    password: 'ViewerPassword123!',
    credits: 100,
    role: 'viewer',
    emailVerified: true,
  },
  {
    email: 'unverified@example.com',
    name: 'Unverified User',
    password: 'UnverifiedPassword123!',
    credits: 100,
    role: 'viewer',
    emailVerified: false,
  },
];

/**
 * User Seed Class
 */
export class UserSeed extends BaseSeed {
  readonly name = 'UserSeed';
  readonly dependencies: string[] = [];

  private createdUserIds: string[] = [];

  constructor(logger?: SeedLogger, options?: SeedOptions) {
    super(logger, options);
  }

  /**
   * Check if users already exist
   */
  async shouldSkip(manager: EntityManager): Promise<boolean> {
    const count = await manager.count(User, {
      where: { email: 'admin@dsket.io' },
    });
    return count > 0;
  }

  /**
   * Run the user seed
   */
  async run(manager: EntityManager): Promise<number> {
    const users: User[] = [];
    const saltRounds = 12;

    for (const config of TEST_USERS) {
      this.verbose(`Creating user: ${config.email}`);

      const passwordHash = await bcrypt.hash(config.password, saltRounds);

      const user = manager.create(User, {
        email: config.email,
        name: config.name,
        passwordHash,
        credits: config.credits,
        emailVerified: config.emailVerified,
        provider: AuthProvider.LOCAL,
        preferences: {
          theme: 'system',
          language: 'en',
          notifications: {
            email: true,
            push: true,
          },
        },
        lastLoginAt: new Date(),
      });

      const savedUser = await manager.save(user);
      users.push(savedUser);
      this.createdUserIds.push(savedUser.id);
    }

    // Create additional random test users
    const additionalUsers = await this.createRandomUsers(manager, 10);
    users.push(...additionalUsers);

    return users.length;
  }

  /**
   * Create random test users for bulk testing
   */
  private async createRandomUsers(manager: EntityManager, count: number): Promise<User[]> {
    const users: User[] = [];
    const saltRounds = 12;
    const passwordHash = await bcrypt.hash('TestPassword123!', saltRounds);

    for (let i = 0; i < count; i++) {
      this.verbose(`Creating random user ${i + 1}/${count}`);

      const user = manager.create(User, {
        email: `testuser${i + 1}@example.com`,
        name: `Test User ${i + 1}`,
        passwordHash,
        credits: Math.floor(Math.random() * 1000) + 100,
        emailVerified: true,
        provider: AuthProvider.LOCAL,
        preferences: {
          theme: ['light', 'dark', 'system'][Math.floor(Math.random() * 3)] as
            | 'light'
            | 'dark'
            | 'system',
          language: 'en',
        },
      });

      const savedUser = await manager.save(user);
      users.push(savedUser);
      this.createdUserIds.push(savedUser.id);
    }

    return users;
  }

  /**
   * Clean up created users
   */
  async cleanup(manager: EntityManager): Promise<void> {
    if (this.createdUserIds.length > 0) {
      await manager.delete(User, this.createdUserIds);
      this.createdUserIds = [];
    }
  }

  /**
   * Get created user IDs for reference by other seeds
   */
  getCreatedUserIds(): string[] {
    return [...this.createdUserIds];
  }
}

/**
 * Get the admin user from the database
 */
export async function getAdminUser(manager: EntityManager): Promise<User | null> {
  return manager.findOne(User, {
    where: { email: 'admin@dsket.io' },
  });
}

/**
 * Get test users by role
 */
export async function getTestUserByRole(
  manager: EntityManager,
  role: 'admin' | 'owner' | 'editor' | 'viewer',
): Promise<User | null> {
  const config = TEST_USERS.find(u => u.role === role);
  if (!config) return null;

  return manager.findOne(User, {
    where: { email: config.email },
  });
}

/**
 * Get all test users
 */
export async function getAllTestUsers(manager: EntityManager): Promise<User[]> {
  const emails = TEST_USERS.map(u => u.email);
  return manager.find(User, {
    where: emails.map(email => ({ email })),
  });
}

export default UserSeed;
