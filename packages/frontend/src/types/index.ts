// Canvas types
export * from './canvas';

// Auth types
export * from './auth';

// AI types
export * from './ai';

// Collaboration types
export * from './collaboration';

// History types
export * from './history';

// Permission types
export * from './permission';

// Folder types
export * from './folder';

// Export types
export * from './export';

// Comment types
export * from './comment';

// User 타입은 types/auth.ts의 단일 정의를 사용 (export * from './auth'로 재내보냄)
// 중복 선언 제거 — 2026-02-27

/**
 * API response wrapper
 */
export interface ApiResponse<T> {
  data: T;
  message?: string;
  success: boolean;
}

/**
 * Pagination parameters
 */
export interface PaginationParams {
  page: number;
  limit: number;
}

/**
 * Paginated response
 */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Sort parameters
 */
export interface SortParams {
  field: string;
  order: 'asc' | 'desc';
}

/**
 * Theme type
 */
export type Theme = 'light' | 'dark' | 'system';

/**
 * UI language type — supported locales for the application interface
 * Single source of truth for app language setting (#736)
 */
export type UILanguage = 'en' | 'ko' | 'ja' | 'zh';
