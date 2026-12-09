/**
 * File API Client
 * Handles file upload, download, and management
 */

import { api, getAccessToken, apiRequest } from './client';
import { API_BASE_URL } from './constants';

/**
 * File type
 */
export type FileType = 'image' | 'video' | 'audio' | 'document' | 'other';

/**
 * File status
 */
export type FileStatus = 'pending' | 'processing' | 'completed' | 'failed';

/**
 * Thumbnail size
 */
export type ThumbnailSize = 'small' | 'medium' | 'large';

/**
 * Thumbnail response
 */
export interface ThumbnailResponse {
  id: string;
  size: ThumbnailSize;
  width: number;
  height: number;
  format: string;
  fileSize: number;
  url?: string;
}

/**
 * File response
 */
export interface FileResponse {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  type: FileType;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  status: FileStatus;
  metadata: Record<string, unknown>;
  canvasId?: string;
  thumbnails?: ThumbnailResponse[];
  createdAt: string;
  updatedAt: string;
  // #896: BE returns storageKey instead of presigned URL — resolved to fresh URL on demand
  storageKey?: string;
}

/**
 * Upload response
 */
export interface UploadResponse {
  file: FileResponse;
  isDuplicate: boolean;
  url?: string;
}

/**
 * File list response
 */
export interface FileListResponse {
  items: FileResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Presigned URL response
 */
export interface PresignedUrlResponse {
  url: string;
  expiresAt: string;
}

/**
 * Upload options
 */
export interface UploadOptions {
  canvasId?: string;
  filename?: string;
  onProgress?: (progress: number) => void;
}

/**
 * Upload a file
 *
 * Uses XMLHttpRequest for progress tracking. Token refresh is handled
 * by retrying with a fresh token on 401 responses.
 */
export async function uploadFile(
  file: File,
  options: UploadOptions = {}
): Promise<UploadResponse> {
  const doUpload = (token: string): Promise<UploadResponse> => {
    const formData = new FormData();
    formData.append('file', file);

    if (options.canvasId) {
      formData.append('canvasId', options.canvasId);
    }

    if (options.filename) {
      formData.append('filename', options.filename);
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && options.onProgress) {
          const progress = Math.round((event.loaded / event.total) * 100);
          options.onProgress(progress);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response = JSON.parse(xhr.responseText);
            resolve(response);
          } catch (_e) {
            reject(new Error('Invalid response format'));
          }
        } else if (xhr.status === 401) {
          reject({ status: 401 });
        } else {
          try {
            const error = JSON.parse(xhr.responseText);
            reject(new Error(error.message || 'Upload failed'));
          } catch {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        }
      });

      xhr.addEventListener('error', () => {
        reject(new Error('Network error during upload'));
      });

      xhr.addEventListener('abort', () => {
        reject(new Error('Upload cancelled'));
      });

      // #829: Set 5-minute timeout to prevent XHR from hanging indefinitely
      xhr.timeout = 300000;
      xhr.addEventListener('timeout', () => {
        reject(new Error('Upload timed out after 5 minutes'));
      });

      xhr.open('POST', `${API_BASE_URL}/files/upload`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.send(formData);
    });
  };

  const token = getAccessToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  try {
    return await doUpload(token);
  } catch (err: unknown) {
    // On 401, use apiRequest to trigger token refresh, then retry upload
    if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 401) {
      // Trigger a lightweight request through api client to refresh the token
      await apiRequest<void>('/auth/me', { method: 'GET' }).catch(() => {});
      const newToken = getAccessToken();
      if (!newToken) {
        throw new Error('Not authenticated');
      }
      return await doUpload(newToken);
    }
    throw err;
  }
}

/**
 * Upload multiple files
 */
export async function uploadFiles(
  files: File[],
  options: UploadOptions = {}
): Promise<UploadResponse[]> {
  const results: UploadResponse[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const result = await uploadFile(file, {
      ...options,
      onProgress: options.onProgress
        ? (progress) => {
            // Calculate overall progress
            const fileProgress = (i / files.length) * 100 + (progress / files.length);
            options.onProgress!(Math.round(fileProgress));
          }
        : undefined,
    });
    results.push(result);
  }

  return results;
}

/**
 * Get file by ID
 */
export async function getFile(id: string): Promise<FileResponse> {
  return api.get<FileResponse>(`/files/${id}`);
}

/**
 * List files
 */
export async function listFiles(params: {
  canvasId?: string;
  type?: FileType;
  mimeType?: string;
  page?: number;
  limit?: number;
} = {}): Promise<FileListResponse> {
  const searchParams = new URLSearchParams();
  if (params.canvasId) searchParams.set('canvasId', params.canvasId);
  if (params.type) searchParams.set('type', params.type);
  if (params.mimeType) searchParams.set('mimeType', params.mimeType);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());

  return api.get<FileListResponse>(`/files?${searchParams.toString()}`);
}

/**
 * #896: Resolve a storageKey to a fresh presigned URL
 * Endpoint: GET /storage/resolve/:key
 */
export async function resolveStorageUrl(storageKey: string): Promise<string> {
  const result = await api.get<{ url: string }>(
    `/storage/resolve/${encodeURIComponent(storageKey)}`
  );
  return result.url;
}

/**
 * Get download URL for file
 */
export async function getDownloadUrl(
  id: string,
  expiresIn?: number
): Promise<PresignedUrlResponse> {
  const params = expiresIn ? `?expiresIn=${expiresIn}` : '';
  return api.get<PresignedUrlResponse>(`/files/${id}/download${params}`);
}

/**
 * Get thumbnail for file
 */
export async function getThumbnail(
  id: string,
  size: ThumbnailSize = 'medium'
): Promise<ThumbnailResponse> {
  return api.get<ThumbnailResponse>(`/files/${id}/thumbnail?size=${size}`);
}

/**
 * Delete file
 */
export async function deleteFile(id: string): Promise<void> {
  return api.delete<void>(`/files/${id}`);
}

/**
 * Check if a file is an image
 */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

/**
 * Get file extension
 */
export function getFileExtension(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? `.${parts.pop()?.toLowerCase()}` : '';
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';

  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * File API namespace export
 */
export const fileApi = {
  uploadFile,
  uploadFiles,
  getFile,
  listFiles,
  resolveStorageUrl,
  getDownloadUrl,
  getThumbnail,
  deleteFile,
  isImageFile,
  getFileExtension,
  formatFileSize,
};
