/**
 * Home 페이지 공유 타입 정의
 */

export interface CanvasCardData {
  id: string;
  name: string;
  description?: string | null;
  updatedAt: string;
  starred?: boolean;
  nodeCount: number;
  thumbnail?: string | null;
  folderId?: string | null;
}

export type ViewMode = 'grid' | 'list';

export interface BreadcrumbItem {
  id: string | null;
  name: string;
}
