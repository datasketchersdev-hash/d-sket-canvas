/**
 * Template 슬라이스 — 캔버스 템플릿 CRUD
 */

import { exportApi } from '@/lib/api/export';
import type { CanvasTemplate, TemplateQuery, CreateTemplateData } from '@/types/export';
import type { TemplateActions, SliceSet, SliceGet } from './types';

export function createTemplateSlice(set: SliceSet, get: SliceGet): TemplateActions {
  return {
    fetchTemplates: async (query?: TemplateQuery) => {
      const currentQuery = query || get().templateQuery;
      set({ isLoadingTemplates: true, templatesError: null, templateQuery: currentQuery }, false, 'fetchTemplates/pending');

      try {
        const result = await exportApi.getTemplates(currentQuery);
        set(
          {
            isLoadingTemplates: false,
            templates: Array.isArray(result?.templates) ? result.templates : [],
            totalTemplates: result.total,
            currentPage: result.page,
            totalPages: result.totalPages,
          },
          false,
          'fetchTemplates/fulfilled',
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch templates';
        set({ isLoadingTemplates: false, templatesError: message }, false, 'fetchTemplates/rejected');
      }
    },

    fetchTemplate: async (templateId: string) => {
      try {
        const template = await exportApi.getTemplate(templateId);
        set({ selectedTemplate: template }, false, 'fetchTemplate/fulfilled');
        return template;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to fetch template';
        set({ templatesError: message }, false, 'fetchTemplate/rejected');
        throw error;
      }
    },

    useTemplate: async (templateId: string, canvasId: string) => {
      set({ isLoadingTemplates: true }, false, 'useTemplate/pending');
      try {
        await exportApi.useTemplate(templateId, canvasId);
        set({ isLoadingTemplates: false }, false, 'useTemplate/fulfilled');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to use template';
        set({ isLoadingTemplates: false, templatesError: message }, false, 'useTemplate/rejected');
        throw error;
      }
    },

    createTemplate: async (canvasId: string, data: CreateTemplateData) => {
      set({ isLoadingTemplates: true }, false, 'createTemplate/pending');
      try {
        const template = await exportApi.createTemplate(canvasId, data);
        set(
          (state) => ({
            isLoadingTemplates: false,
            templates: [template, ...state.templates],
            totalTemplates: state.totalTemplates + 1,
          }),
          false,
          'createTemplate/fulfilled',
        );
        return template;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to create template';
        set({ isLoadingTemplates: false, templatesError: message }, false, 'createTemplate/rejected');
        throw error;
      }
    },

    deleteTemplate: async (templateId: string) => {
      try {
        await exportApi.deleteTemplate(templateId);
        set(
          (state) => ({
            templates: state.templates.filter((t) => t.id !== templateId),
            totalTemplates: Math.max(0, state.totalTemplates - 1),
            selectedTemplate: state.selectedTemplate?.id === templateId ? null : state.selectedTemplate,
          }),
          false,
          'deleteTemplate/fulfilled',
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to delete template';
        set({ templatesError: message }, false, 'deleteTemplate/rejected');
        throw error;
      }
    },

    setSelectedTemplate: (template: CanvasTemplate | null) => {
      set({ selectedTemplate: template }, false, 'setSelectedTemplate');
    },

    fetchCategories: async () => {
      try {
        const categories = await exportApi.getTemplateCategories();
        set({ templateCategories: Array.isArray(categories) ? categories : [] }, false, 'fetchCategories/fulfilled');
      } catch {
        set(
          {
            templateCategories: [
              'diagram', 'flowchart', 'mindmap', 'architecture',
              'wireframe', 'org_chart', 'timeline', 'other',
            ],
          },
          false,
          'fetchCategories/fallback',
        );
      }
    },

    setTemplateQuery: (query: Partial<TemplateQuery>) => {
      set((state) => ({ templateQuery: { ...state.templateQuery, ...query } }), false, 'setTemplateQuery');
    },

    clearTemplates: () => {
      set(
        {
          templates: [],
          selectedTemplate: null,
          templatesError: null,
          templateQuery: { page: 1, limit: 12 },
          totalTemplates: 0,
          currentPage: 1,
          totalPages: 1,
        },
        false,
        'clearTemplates',
      );
    },
  };
}
