/**
 * DI injection tokens for the database abstraction layer.
 *
 * Module-level repository tokens are defined in each module's own providers file.
 * This file holds only cross-cutting tokens that are registered by DatabaseModule.
 */
export const TRANSACTION_MANAGER = Symbol('TRANSACTION_MANAGER');
