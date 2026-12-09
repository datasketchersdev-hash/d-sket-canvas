/**
 * FileNode Utilities
 * 파일 카테고리/아이콘 매핑 및 확장자 처리 유틸리티
 */

import {
  FileText,
  ImageIcon,
  Film,
  Music,
  File,
  FileCode2,
  Archive,
  Table2,
  MonitorPlay,
  type LucideIcon,
} from 'lucide-react';

export type FileCategory = 'image' | 'pdf' | 'video' | 'audio' | 'text' | 'code' | 'other';

/**
 * URL 또는 파일명에서 확장자를 추출합니다.
 */
export function getFileExtension(url: string): string {
  try {
    const pathname = new URL(url, 'http://localhost').pathname;
    return pathname.split('.').pop()?.toLowerCase() || '';
  } catch {
    return url.split('.').pop()?.toLowerCase() || '';
  }
}

/**
 * 확장자에서 파일 카테고리를 반환합니다.
 */
export function getFileCategory(ext: string): FileCategory {
  const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'ico'];
  const PDF = ['pdf'];
  const VIDEO = ['mp4', 'webm', 'ogg', 'mov'];
  const AUDIO = ['mp3', 'wav', 'aac', 'flac'];
  const TEXT = ['txt', 'csv', 'json', 'md', 'log', 'xml', 'yaml', 'yml'];
  const CODE = ['js', 'ts', 'jsx', 'tsx', 'py', 'html', 'css', 'scss', 'java', 'go', 'rs', 'sql', 'sh'];

  if (IMAGE.includes(ext)) return 'image';
  if (PDF.includes(ext)) return 'pdf';
  if (VIDEO.includes(ext)) return 'video';
  if (AUDIO.includes(ext)) return 'audio';
  if (TEXT.includes(ext)) return 'text';
  if (CODE.includes(ext)) return 'code';
  return 'other';
}

/**
 * 카테고리 및 특정 확장자별 아이콘 매핑
 */
export const CATEGORY_ICONS: Record<FileCategory, LucideIcon> = {
  image: ImageIcon,
  pdf: FileText,
  video: Film,
  audio: Music,
  text: FileText,
  code: FileCode2,
  other: File,
};

export const EXT_ICONS: Record<string, LucideIcon> = {
  zip: Archive,
  rar: Archive,
  tar: Archive,
  gz: Archive,
  '7z': Archive,
  doc: FileText,
  docx: FileText,
  xls: Table2,
  xlsx: Table2,
  ppt: MonitorPlay,
  pptx: MonitorPlay,
};

export function getIconForFile(ext: string, category: FileCategory): LucideIcon {
  return EXT_ICONS[ext] ?? CATEGORY_ICONS[category];
}

/** 확장자별 아이콘 배경 색상 */
export const EXT_ICON_COLORS: Record<string, { bg: string; icon: string }> = {
  zip: { bg: 'bg-purple-100 dark:bg-purple-900/30', icon: 'text-purple-600 dark:text-purple-400' },
  rar: { bg: 'bg-purple-100 dark:bg-purple-900/30', icon: 'text-purple-600 dark:text-purple-400' },
  tar: { bg: 'bg-purple-100 dark:bg-purple-900/30', icon: 'text-purple-600 dark:text-purple-400' },
  gz: { bg: 'bg-purple-100 dark:bg-purple-900/30', icon: 'text-purple-600 dark:text-purple-400' },
  '7z': { bg: 'bg-purple-100 dark:bg-purple-900/30', icon: 'text-purple-600 dark:text-purple-400' },
  doc: { bg: 'bg-blue-100 dark:bg-blue-900/30', icon: 'text-blue-600 dark:text-blue-400' },
  docx: { bg: 'bg-blue-100 dark:bg-blue-900/30', icon: 'text-blue-600 dark:text-blue-400' },
  xls: { bg: 'bg-green-100 dark:bg-green-900/30', icon: 'text-green-600 dark:text-green-400' },
  xlsx: { bg: 'bg-green-100 dark:bg-green-900/30', icon: 'text-green-600 dark:text-green-400' },
  ppt: { bg: 'bg-orange-100 dark:bg-orange-900/30', icon: 'text-orange-600 dark:text-orange-400' },
  pptx: { bg: 'bg-orange-100 dark:bg-orange-900/30', icon: 'text-orange-600 dark:text-orange-400' },
};

/**
 * 레거시 presigned URL에서 storageKey를 추출.
 * 예: "/api/v1/storage/download/uploads%2Fuser%2Ffile.jpg?token=...&expires=..."
 *   → "uploads/user/file.jpg"
 */
export function extractStorageKeyFromLegacyUrl(value: string): string | null {
  const prefix = '/api/v1/storage/download/';
  if (!value.startsWith(prefix)) return null;
  const rest = value.slice(prefix.length);
  const keyEncoded = rest.split('?')[0] ?? rest;
  return decodeURIComponent(keyEncoded);
}

/** storageKey가 URL인지 판단 (URL이 아니면 resolve 필요) */
export function isDirectUrl(value: string): boolean {
  // 레거시 presigned URL은 만료될 수 있으므로 direct URL로 취급하지 않음
  if (value.startsWith('/api/v1/storage/download/')) return false;
  return (
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('blob:') ||
    value.startsWith('data:') ||
    value.startsWith('/')
  );
}
