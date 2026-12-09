/**
 * User Factory
 *
 * Factory functions for creating User entities in tests.
 * Provides various user configurations for different test scenarios.
 */

import { v4 as uuidv4 } from 'uuid';
import { User, AuthProvider } from '../../src/entities';

/**
 * Faker-like utility for generating test data
 */
const faker = {
  string: {
    uuid: () => uuidv4(),
  },
  internet: {
    email: () => `test-${Date.now()}-${Math.random().toString(36).substring(7)}@example.com`,
    userName: () => `user_${Math.random().toString(36).substring(7)}`,
  },
  person: {
    fullName: () => {
      const firstNames = ['John', 'Jane', 'Alice', 'Bob', 'Charlie', 'Diana', 'Eve', 'Frank'];
      const lastNames = [
        'Smith',
        'Johnson',
        'Williams',
        'Brown',
        'Jones',
        'Garcia',
        'Miller',
        'Davis',
      ];
      return `${firstNames[Math.floor(Math.random() * firstNames.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`;
    },
  },
  image: {
    avatar: () =>
      `https://api.dicebear.com/7.x/avataaars/svg?seed=${Math.random().toString(36).substring(7)}`,
  },
};

/**
 * Default password hash for test users
 * This is a bcrypt hash of 'TestPassword123!'
 */
const DEFAULT_PASSWORD_HASH = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/X4ed1rLj.zPwFCPCS';

/**
 * Create a basic user entity
 *
 * @param overrides - Partial user properties to override defaults
 * @returns User entity
 */
export const createUser = (overrides?: Partial<User>): User => {
  const user = new User();

  user.id = overrides?.id ?? faker.string.uuid();
  user.email = overrides?.email ?? faker.internet.email();
  user.name = overrides?.name ?? faker.person.fullName();
  user.avatar = overrides?.avatar ?? null;
  user.provider = overrides?.provider ?? AuthProvider.LOCAL;
  user.providerId = overrides?.providerId ?? null;
  user.passwordHash = overrides?.passwordHash ?? DEFAULT_PASSWORD_HASH;
  user.emailVerified = overrides?.emailVerified ?? true;
  user.credits = overrides?.credits ?? 100;
  user.preferences = overrides?.preferences ?? {};
  user.lastLoginAt = overrides?.lastLoginAt ?? new Date();
  user.createdAt = overrides?.createdAt ?? new Date();
  user.updatedAt = overrides?.updatedAt ?? new Date();

  return user;
};

/**
 * Create an admin user
 */
export const createAdminUser = (overrides?: Partial<User>): User => {
  return createUser({
    email: 'admin@dsket.io',
    name: 'Admin User',
    credits: 10000,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create a user with viewer role (limited credits)
 */
export const createViewerUser = (overrides?: Partial<User>): User => {
  return createUser({
    credits: 10,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create a user with editor role (moderate credits)
 */
export const createEditorUser = (overrides?: Partial<User>): User => {
  return createUser({
    credits: 500,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create a user with owner role (high credits)
 */
export const createOwnerUser = (overrides?: Partial<User>): User => {
  return createUser({
    credits: 5000,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create a Google OAuth user
 */
export const createGoogleUser = (overrides?: Partial<User>): User => {
  return createUser({
    provider: AuthProvider.GOOGLE,
    providerId: `google-${Math.random().toString(36).substring(7)}`,
    passwordHash: null,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create a GitHub OAuth user
 */
export const createGitHubUser = (overrides?: Partial<User>): User => {
  return createUser({
    provider: AuthProvider.GITHUB,
    providerId: `github-${Math.random().toString(36).substring(7)}`,
    passwordHash: null,
    emailVerified: true,
    ...overrides,
  });
};

/**
 * Create an unverified user
 */
export const createUnverifiedUser = (overrides?: Partial<User>): User => {
  return createUser({
    emailVerified: false,
    ...overrides,
  });
};

/**
 * Create a user with no credits
 */
export const createUserWithNoCredits = (overrides?: Partial<User>): User => {
  return createUser({
    credits: 0,
    ...overrides,
  });
};

/**
 * Create a user with custom preferences
 */
export const createUserWithPreferences = (
  preferences: User['preferences'],
  overrides?: Partial<User>,
): User => {
  return createUser({
    preferences,
    ...overrides,
  });
};

/**
 * Create multiple users at once
 */
export const createUsers = (count: number, overrides?: Partial<User>): User[] => {
  return Array.from({ length: count }, (_, index) =>
    createUser({
      name: `Test User ${index + 1}`,
      email: `test-user-${index + 1}-${Date.now()}@example.com`,
      ...overrides,
    }),
  );
};

/**
 * User factory builder for fluent API
 *
 * @example
 * ```typescript
 * const user = UserFactory
 *   .create()
 *   .withEmail('test@example.com')
 *   .withCredits(1000)
 *   .asAdmin()
 *   .build();
 * ```
 */
export class UserFactory {
  private user: Partial<User> = {};

  static create(): UserFactory {
    return new UserFactory();
  }

  withId(id: string): UserFactory {
    this.user.id = id;
    return this;
  }

  withEmail(email: string): UserFactory {
    this.user.email = email;
    return this;
  }

  withName(name: string): UserFactory {
    this.user.name = name;
    return this;
  }

  withAvatar(avatar: string): UserFactory {
    this.user.avatar = avatar;
    return this;
  }

  withCredits(credits: number): UserFactory {
    this.user.credits = credits;
    return this;
  }

  withProvider(provider: AuthProvider, providerId?: string): UserFactory {
    this.user.provider = provider;
    this.user.providerId = providerId ?? `${provider}-${uuidv4()}`;
    return this;
  }

  withPreferences(preferences: User['preferences']): UserFactory {
    this.user.preferences = preferences;
    return this;
  }

  verified(): UserFactory {
    this.user.emailVerified = true;
    return this;
  }

  unverified(): UserFactory {
    this.user.emailVerified = false;
    return this;
  }

  asAdmin(): UserFactory {
    this.user.credits = 10000;
    return this;
  }

  asViewer(): UserFactory {
    this.user.credits = 10;
    return this;
  }

  asEditor(): UserFactory {
    this.user.credits = 500;
    return this;
  }

  asOwner(): UserFactory {
    this.user.credits = 5000;
    return this;
  }

  build(): User {
    return createUser(this.user);
  }

  buildMany(count: number): User[] {
    return Array.from({ length: count }, () => this.build());
  }
}

export default {
  createUser,
  createAdminUser,
  createViewerUser,
  createEditorUser,
  createOwnerUser,
  createGoogleUser,
  createGitHubUser,
  createUnverifiedUser,
  createUserWithNoCredits,
  createUserWithPreferences,
  createUsers,
  UserFactory,
};
