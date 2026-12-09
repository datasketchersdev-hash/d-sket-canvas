/**
 * Seeds Index
 *
 * Central export for all seed scripts.
 */

export { BaseSeed, SeedResult, SeedOptions, SeedLogger, SeedRegistry } from './base-seed';
export { UserSeed, getAdminUser, getTestUserByRole, getAllTestUsers } from './user.seed';
export { WorkspaceSeed, getDemoWorkspace, getWorkspaceBySlug } from './workspace.seed';
export { CanvasSeed } from './canvas.seed';
export { TemplateSeed } from './template.seed';

// Re-export all seed classes for easy access
import { UserSeed } from './user.seed';
import { WorkspaceSeed } from './workspace.seed';
import { CanvasSeed } from './canvas.seed';
import { TemplateSeed } from './template.seed';

/**
 * All available seed classes
 */
export const seedClasses = {
  UserSeed,
  WorkspaceSeed,
  CanvasSeed,
  TemplateSeed,
};

/**
 * Get all seeds in execution order
 */
export function getAllSeeds() {
  return [new UserSeed(), new WorkspaceSeed(), new CanvasSeed(), new TemplateSeed()];
}

export default getAllSeeds;
