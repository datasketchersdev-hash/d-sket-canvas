/**
 * Create Template Dialog Component
 * Modal dialog for creating a new template from a canvas
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import {
  X,
  Save,
  FileText,
  Tag,
  FolderOpen,
  Globe2,
  Check,
  Layout,
  GitBranch,
  Workflow,
  Network,
  Clock,
  Users,
  Grid3X3,
  type LucideIcon,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { Switch } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { toast } from '@/hooks/mvvm/useToastVM';
import { useExportVM } from '@/hooks/mvvm/useExportVM';
import type { TemplateCategory, CreateTemplateData, CanvasTemplate } from '@/types/export';

export interface CreateTemplateDialogProps {
  canvasId: string;
  canvasName: string;
  isOpen: boolean;
  onClose: () => void;
  onCreateComplete?: (template: CanvasTemplate) => void;
}

const categoryIcons: Record<string, LucideIcon> = {
  diagram: Layout,
  flowchart: Workflow,
  mindmap: GitBranch,
  architecture: Network,
  wireframe: FileText,
  org_chart: Users,
  timeline: Clock,
  other: Grid3X3,
};

const categoryLabels: Record<string, { en: string; ko: string; ja: string }> = {
  diagram: { en: 'Diagram', ko: '다이어그램', ja: 'ダイアグラム' },
  flowchart: { en: 'Flowchart', ko: '순서도', ja: 'フローチャート' },
  mindmap: { en: 'Mind Map', ko: '마인드맵', ja: 'マインドマップ' },
  architecture: { en: 'Architecture', ko: '아키텍처', ja: 'アーキテクチャ' },
  wireframe: { en: 'Wireframe', ko: '와이어프레임', ja: 'ワイヤーフレーム' },
  org_chart: { en: 'Org Chart', ko: '조직도', ja: '組織図' },
  timeline: { en: 'Timeline', ko: '타임라인', ja: 'タイムライン' },
  other: { en: 'Other', ko: '기타', ja: 'その他' },
};

/**
 * Create Template Dialog for saving a canvas as a template
 */
export const CreateTemplateDialog = memo(function CreateTemplateDialog({
  canvasId,
  canvasName,
  isOpen,
  onClose,
  onCreateComplete,
}: CreateTemplateDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TemplateCategory | string>('diagram');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    isLoadingTemplates: isLoading,
    templateCategories: categories,
    createTemplate,
    fetchCategories,
  } = useExportVM();

  // Fetch categories on mount
  useEffect(() => {
    if (isOpen) {
      fetchCategories();
    }
  }, [isOpen, fetchCategories]);

  // Initialize name from canvas name
  useEffect(() => {
    if (isOpen && canvasName) {
      setName(`${canvasName} Template`);
    }
  }, [isOpen, canvasName]);

  // Reset state when dialog closes
  useEffect(() => {
    if (!isOpen) {
      setName('');
      setDescription('');
      setCategory('diagram');
      setTags([]);
      setTagInput('');
      setIsPublic(false);
      setIsSuccess(false);
      setError(null);
    }
  }, [isOpen]);

  // Handle tag input
  const handleTagInputKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter' || event.key === ',') {
        event.preventDefault();
        const tag = tagInput.trim().toLowerCase();
        if (tag && !tags.includes(tag) && tags.length < 10) {
          setTags([...tags, tag]);
          setTagInput('');
        }
      } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
        setTags(tags.slice(0, -1));
      }
    },
    [tagInput, tags]
  );

  const removeTag = useCallback((tagToRemove: string) => {
    setTags((prev) => prev.filter((tag) => tag !== tagToRemove));
  }, []);

  // Handle create
  const handleCreate = useCallback(async () => {
    if (!name.trim()) {
      setError('Name is required');
      return;
    }

    setError(null);

    const data: CreateTemplateData = {
      name: name.trim(),
      description: description.trim() || undefined,
      category,
      tags: tags.length > 0 ? tags : undefined,
      isPublic,
    };

    try {
      const template = await createTemplate(canvasId, data);
      setIsSuccess(true);
      onCreateComplete?.(template);

      // Auto-close after success
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create template';
      setError(message);
      toast.error('Failed to create template', message);
    }
  }, [canvasId, name, description, category, tags, isPublic, createTemplate, onCreateComplete, onClose]);

  const handleClose = useCallback(() => {
    if (!isLoading) {
      onClose();
    }
  }, [isLoading, onClose]);

  const availableCategories = categories.length > 0 ? categories : Object.keys(categoryLabels);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent size="lg" showCloseButton={false}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-100 dark:bg-accent-900">
                <FileText className="h-5 w-5 text-accent-500" />
              </div>
              <div>
                <DialogTitle>
                  Create Template
                </DialogTitle>
                <DialogDescription>
                  Save &quot;{canvasName}&quot; as a reusable template
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label="Close"
                disabled={isLoading}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Success State */}
            {isSuccess ? (
              <div className="flex flex-col items-center justify-center py-8">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success-100 dark:bg-success-900 mb-4">
                  <Check className="h-8 w-8 text-success-500" />
                </div>
                <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                  Template Created!
                </h3>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                  Your template is now available in the gallery
                </p>
              </div>
            ) : (
              <>
                {/* Name */}
                <div>
                  <Label htmlFor="template-name" className="text-sm mb-1.5 block">
                    Name *
                  </Label>
                  <Input
                    id="template-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter template name"
                    disabled={isLoading}
                    maxLength={100}
                  />
                </div>

                {/* Description */}
                <div>
                  <Label htmlFor="template-description" className="text-sm mb-1.5 block">
                    Description
                  </Label>
                  <textarea
                    id="template-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe what this template is for..."
                    disabled={isLoading}
                    maxLength={500}
                    rows={3}
                    className={cn(
                      'w-full px-3 py-2 text-sm rounded-lg border border-[var(--color-border)] bg-transparent',
                      'placeholder:text-[var(--color-text-tertiary)]',
                      'focus:outline-none focus:border-[var(--color-border-strong)]',
                      'resize-none'
                    )}
                  />
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                    {description.length}/500 characters
                  </p>
                </div>

                {/* Category */}
                <div>
                  <Label className="text-sm mb-2 flex items-center gap-2">
                    <FolderOpen className="h-4 w-4" />
                    Category
                  </Label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {availableCategories.map((cat) => {
                      const Icon = categoryIcons[cat] || Grid3X3;
                      return (
                        <button
                          key={cat}
                          onClick={() => setCategory(cat)}
                          disabled={isLoading}
                          className={cn(
                            'flex flex-col items-center gap-1.5 p-3 rounded-lg border transition-all',
                            category === cat
                              ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                              : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-button-selected-border)]'
                          )}
                        >
                          <Icon className="h-5 w-5" />
                          <span className="text-xs font-medium">
                            {categoryLabels[cat]?.en || cat}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tags */}
                <div>
                  <Label className="text-sm mb-2 flex items-center gap-2">
                    <Tag className="h-4 w-4" />
                    Tags
                  </Label>
                  <div
                    className={cn(
                      'flex flex-wrap gap-1.5 p-2 min-h-[42px] rounded-lg border border-[var(--color-border)]',
                      'focus-within:border-[var(--color-border-strong)]'
                    )}
                  >
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="flex items-center gap-1 px-2 py-0.5 bg-[var(--color-hover)] rounded-full text-sm"
                      >
                        {tag}
                        <button
                          onClick={() => removeTag(tag)}
                          disabled={isLoading}
                          className="hover:text-error-500"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={handleTagInputKeyDown}
                      placeholder={tags.length === 0 ? 'Add tags (press Enter)' : ''}
                      disabled={isLoading || tags.length >= 10}
                      className="flex-1 min-w-[100px] bg-transparent text-sm outline-none placeholder:text-[var(--color-text-tertiary)]"
                    />
                  </div>
                  <p className="text-xs text-[var(--color-text-tertiary)] mt-1">
                    {tags.length}/10 tags
                  </p>
                </div>

                {/* Public Toggle */}
                <div className="flex items-center justify-between p-4 rounded-lg border border-[var(--color-border)]">
                  <div className="flex items-start gap-3">
                    <Globe2 className="h-5 w-5 text-[var(--color-text-tertiary)] mt-0.5" />
                    <div>
                      <Label className="text-sm font-medium">Make Public</Label>
                      <p className="text-xs text-[var(--color-text-tertiary)]">
                        Allow others to discover and use this template
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={isPublic}
                    onCheckedChange={setIsPublic}
                    disabled={isLoading}
                  />
                </div>

                {/* Preview Placeholder */}
                <div className="rounded-lg border border-[var(--color-border)] overflow-hidden">
                  <div className="px-4 py-2 bg-[var(--color-hover)] border-b border-[var(--color-border)]">
                    <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                      Preview
                    </span>
                  </div>
                  <div className="aspect-video bg-[var(--color-surface)] flex items-center justify-center">
                    <div className="text-center">
                      {categoryIcons[category] && (
                        <div className="mx-auto mb-2">
                          {(() => {
                            const Icon = categoryIcons[category];
                            return <Icon className="h-12 w-12 text-[var(--color-text-tertiary)]" />;
                          })()}
                        </div>
                      )}
                      <p className="text-sm text-[var(--color-text-tertiary)]">
                        Canvas preview will appear here
                      </p>
                    </div>
                  </div>
                </div>

                {/* Error */}
                {error && (
                  <div className="p-3 rounded-lg bg-error-50 dark:bg-error-950 border border-error-200 dark:border-error-800">
                    <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          {!isSuccess && (
            <div className="flex items-center justify-end gap-2 border-t border-[var(--color-border)] px-6 py-4">
              <Button variant="ghost" onClick={handleClose} disabled={isLoading}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreate}
                disabled={!name.trim() || isLoading}
                isLoading={isLoading}
              >
                <Save className="h-4 w-4 mr-1.5" />
                Create Template
              </Button>
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
});

export default CreateTemplateDialog;
