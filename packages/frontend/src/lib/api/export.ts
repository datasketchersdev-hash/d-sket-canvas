/**
 * Export/Import API
 * API functions for canvas export, import, and template operations
 */

import { api, apiRequest } from './client';
import type {
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
  ImportValidationResult,
  CanvasTemplate,
  CreateTemplateData,
  TemplateQuery,
} from '@/types/export';

/**
 * Export a canvas to the specified format
 */
export async function exportCanvas(
  canvasId: string,
  options: ExportOptions
): Promise<ExportResult> {
  return api.post<ExportResult>(`/canvas/${canvasId}/export`, {
    format: options.format,
    // UI scale is the requested output multiplier; do not multiply by server DPR again.
    ...(options.png && { pngOptions: { ...options.png, pixelRatio: 1 } }),
    ...(options.pdf && { pdfOptions: options.pdf }),
    ...(options.svg && { svgOptions: options.svg }),
    ...(options.json && { jsonOptions: options.json }),
  });
}

/**
 * Get saved export settings for a canvas
 */
export async function getExportSettings(canvasId: string): Promise<ExportOptions | null> {
  try {
    return await api.get<ExportOptions>(`/canvas/${canvasId}/export/settings`);
  } catch {
    return null;
  }
}

/**
 * Save export settings for a canvas
 */
export async function saveExportSettings(
  canvasId: string,
  options: ExportOptions
): Promise<void> {
  await api.put(`/canvas/${canvasId}/export/settings`, options);
}

/**
 * Import content from a file to a canvas
 */
export async function importFromFile(
  canvasId: string,
  file: File,
  options: ImportOptions
): Promise<ImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  // Send each option as individual form field (NestJS doesn't auto-parse JSON in multipart)
  if (options.format) {
    formData.append('format', options.format);
  }
  if (options.mergeStrategy) {
    formData.append('mergeStrategy', options.mergeStrategy);
  }
  if (options.positionOffset) {
    formData.append('positionOffset[x]', String(options.positionOffset.x));
    formData.append('positionOffset[y]', String(options.positionOffset.y));
  }

  return apiRequest<ImportResult>(`/canvas/${canvasId}/import`, {
    method: 'POST',
    body: formData,
  });
}

/**
 * Import content from JSON data directly
 */
export async function importFromJSON(
  canvasId: string,
  data: unknown,
  options: ImportOptions
): Promise<ImportResult> {
  return api.post<ImportResult>(`/canvas/${canvasId}/import/json`, {
    data,
    options,
  });
}

/**
 * Validate import data before importing
 */
export async function validateImport(
  data: unknown,
  format?: string
): Promise<ImportValidationResult> {
  return api.post<ImportValidationResult>('/canvas/import/validate', {
    data,
    format,
  });
}

/**
 * Get list of templates with optional filtering
 */
export async function getTemplates(query?: TemplateQuery): Promise<{
  templates: CanvasTemplate[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const params = new URLSearchParams();

  if (query?.category) params.append('category', query.category);
  if (query?.search) params.append('search', query.search);
  if (query?.isOfficial !== undefined) params.append('isOfficial', String(query.isOfficial));
  if (query?.isPublic !== undefined) params.append('isPublic', String(query.isPublic));
  if (query?.tags?.length) params.append('tags', query.tags.join(','));
  if (query?.page) params.append('page', String(query.page));
  if (query?.limit) params.append('limit', String(query.limit));
  if (query?.sortBy) {
    // TemplateFilter uses UI sort modes; backend expects entity fields.
    const sortBy = query.sortBy === 'popular' ? 'usageCount' : query.sortBy === 'latest' ? 'createdAt' : query.sortBy;
    params.append('sortBy', sortBy);
  }

  const queryString = params.toString();
  const endpoint = `/templates${queryString ? `?${queryString}` : ''}`;

  const result = await api.get<Record<string, unknown>>(endpoint);

  // BE returns { items, total, page, limit, totalPages } — normalize to FE expected shape
  const templates = Array.isArray(result?.templates)
    ? result.templates
    : Array.isArray(result?.items)
      ? result.items
      : [];

  return {
    templates: templates as CanvasTemplate[],
    total: (result?.total as number) ?? 0,
    page: (result?.page as number) ?? 1,
    totalPages: (result?.totalPages as number) ?? 1,
  };
}

/**
 * Get a single template by ID
 */
export async function getTemplate(templateId: string): Promise<CanvasTemplate> {
  return api.get<CanvasTemplate>(`/templates/${templateId}`);
}

/**
 * Create a new template from a canvas
 */
export async function createTemplate(
  canvasId: string,
  data: CreateTemplateData
): Promise<CanvasTemplate> {
  return api.post<CanvasTemplate>(`/canvas/${canvasId}/templates`, data);
}

/**
 * Update an existing template
 */
export async function updateTemplate(
  templateId: string,
  data: Partial<CreateTemplateData>
): Promise<CanvasTemplate> {
  return api.patch<CanvasTemplate>(`/templates/${templateId}`, data);
}

/**
 * Delete a template
 */
export async function deleteTemplate(templateId: string): Promise<void> {
  await api.delete(`/templates/${templateId}`);
}

/**
 * Use a template to populate a canvas
 */
export async function useTemplate(
  templateId: string,
  canvasId: string
): Promise<void> {
  await api.post(`/templates/${templateId}/use`, { canvasId });
}

/**
 * Get template categories
 */
export async function getTemplateCategories(): Promise<string[]> {
  const result = await api.get<{ categories: { name: string; count: number }[] } | string[]>('/templates/categories');
  // BE returns { categories: [{name, count}] }, normalize to string[]
  if (Array.isArray(result)) return result;
  if (result && 'categories' in result && Array.isArray(result.categories)) {
    return result.categories.map((c) => c.name);
  }
  return [];
}

/**
 * Get popular templates
 */
export async function getPopularTemplates(limit = 10): Promise<CanvasTemplate[]> {
  const result = await api.get<{ templates: CanvasTemplate[] }>(
    `/templates/popular?limit=${limit}`
  );
  return result.templates;
}

/**
 * Get templates created by current user
 */
export async function getMyTemplates(): Promise<CanvasTemplate[]> {
  const result = await api.get<{ templates: CanvasTemplate[] }>('/templates/my');
  return result.templates;
}

/**
 * Export API object for convenient access
 */
export const exportApi = {
  exportCanvas,
  getExportSettings,
  saveExportSettings,
  importFromFile,
  importFromJSON,
  validateImport,
  getTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  useTemplate,
  getTemplateCategories,
  getPopularTemplates,
  getMyTemplates,
};

export default exportApi;
