/**
 * Type Guard Utilities
 *
 * Runtime type checking utilities to replace unsafe type casting
 */

import { User } from '../../entities/user.entity';
import { CanvasNode, CanvasEdge } from '../../entities/canvas.entity';

/**
 * Type guard for User
 */
export function isUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    'id' in obj && 'email' in obj && typeof obj.id === 'string' && typeof obj.email === 'string'
  );
}

/**
 * Type guard for User with refresh token
 */
export interface UserWithRefreshToken extends User {
  refreshToken: string;
}

export function isUserWithRefreshToken(value: unknown): value is UserWithRefreshToken {
  return isUser(value) && 'refreshToken' in value && typeof value.refreshToken === 'string';
}

/**
 * Type guard for Error
 */
export function isError(value: unknown): value is Error {
  return value instanceof Error;
}

/**
 * Type guard for Record<string, unknown>
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Type guard for string or string array
 */
export function isStringOrStringArray(value: unknown): value is string | string[] {
  return (
    typeof value === 'string' || (Array.isArray(value) && value.every(v => typeof v === 'string'))
  );
}

/**
 * Type guard for CanvasNode
 */
export function isCanvasNode(value: unknown): value is CanvasNode {
  return (
    isRecord(value) &&
    'id' in value &&
    'type' in value &&
    'x' in value &&
    'y' in value &&
    typeof value.id === 'string' &&
    typeof value.type === 'string' &&
    typeof value.x === 'number' &&
    typeof value.y === 'number'
  );
}

/**
 * Type guard for CanvasEdge
 */
export function isCanvasEdge(value: unknown): value is CanvasEdge {
  return (
    isRecord(value) &&
    'id' in value &&
    'fromNode' in value &&
    'toNode' in value &&
    typeof value.id === 'string' &&
    typeof value.fromNode === 'string' &&
    typeof value.toNode === 'string'
  );
}

/**
 * Type guard for position data
 */
export interface PositionData {
  x: number;
  y: number;
}

export function isPositionData(value: unknown): value is PositionData {
  return (
    isRecord(value) &&
    'x' in value &&
    'y' in value &&
    typeof value.x === 'number' &&
    typeof value.y === 'number'
  );
}

/**
 * Type guard for edge connection data
 */
export interface EdgeConnectionData {
  fromNode?: string;
  toNode?: string;
}

export function isEdgeConnectionData(value: unknown): value is EdgeConnectionData {
  if (!isRecord(value)) return false;

  if ('fromNode' in value && typeof value.fromNode !== 'string') return false;
  if ('toNode' in value && typeof value.toNode !== 'string') return false;

  return true;
}

/**
 * Safely extract string from unknown value
 */
export function toSafeString(value: unknown, defaultValue = ''): string {
  return typeof value === 'string' ? value : defaultValue;
}

/**
 * Safely extract string or string array from unknown value
 */
export function toSafeStringOrArray(
  value: unknown,
  defaultValue: string | string[] = '',
): string | string[] {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every(v => typeof v === 'string')) return value;
  return defaultValue;
}
