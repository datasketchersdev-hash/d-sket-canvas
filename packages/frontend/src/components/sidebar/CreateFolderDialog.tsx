/**
 * Create Folder Dialog
 * Modal dialog for creating a new folder
 *
 * #1270: 비즈니스 로직은 useCreateFolderDialog ViewModel 훅으로 추출.
 * 이 컴포넌트는 vm 결과만 소비하는 View.
 *
 * #1312 E-2: 다른 폼 dialog와 일관되게 design-system Dialog Header/Body/Footer
 * primitive를 사용하도록 정규화. 푸터 버튼은 FormDialogActions로 공통화.
 */

import { memo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@d-sket/design-system';
import { FolderPlus } from 'lucide-react';

import { Input } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { useCreateFolderDialog } from '@/hooks/useCreateFolderDialog';
import { FOLDER_COLORS, FOLDER_ICONS } from '@/types';
import { FormDialogActions, FormField } from '@/components/common';

// ============================================================================
// Types
// ============================================================================

export interface CreateFolderDialogProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  parentId?: string | null;
  parentName?: string;
}

// ============================================================================
// Color Picker
// ============================================================================

interface ColorPickerProps {
  value?: string;
  onChange: (color: string | undefined) => void;
}

const ColorPicker = memo(function ColorPicker({ value, onChange }: ColorPickerProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {FOLDER_COLORS.map((color) => (
        <button
          key={color.id}
          type="button"
          className={cn(
            'h-7 w-7 rounded-md border-2 transition-all',
            value === color.value
              ? 'border-primary-500 ring-2 ring-primary-500/30'
              : 'border-transparent hover:border-[var(--color-border)]',
            !color.value && 'bg-[var(--color-hover)] border-[var(--color-border)]'
          )}
          style={color.value ? { backgroundColor: color.value } : undefined}
          onClick={() => onChange(color.value)}
          aria-label={color.name}
          title={color.name}
        />
      ))}
    </div>
  );
});

// ============================================================================
// Icon Picker
// ============================================================================

interface IconPickerProps {
  value?: string;
  onChange: (icon: string | undefined) => void;
}

const IconPicker = memo(function IconPicker({ value, onChange }: IconPickerProps) {
  const getIconEmoji = (icon?: string): string => {
    const iconMap: Record<string, string> = {
      star: '★',
      heart: '♥',
      bookmark: '\u{1F516}',
      flag: '\u{1F6A9}',
      archive: '\u{1F4E6}',
      inbox: '\u{1F4E5}',
      briefcase: '\u{1F4BC}',
    };
    return icon ? iconMap[icon] || '\u{1F4C1}' : '\u{1F4C1}';
  };

  return (
    <div className="flex flex-wrap gap-2">
      {FOLDER_ICONS.map((icon) => (
        <button
          key={icon.id}
          type="button"
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-md border-2 text-lg transition-all',
            value === icon.value
              ? 'border-primary-500 bg-primary-500/10'
              : 'border-transparent hover:bg-[var(--color-hover)]'
          )}
          onClick={() => onChange(icon.value)}
          title={icon.name}
        >
          {getIconEmoji(icon.value)}
        </button>
      ))}
    </div>
  );
});

// ============================================================================
// Main Component
// ============================================================================

export const CreateFolderDialog = memo(function CreateFolderDialog({
  isOpen,
  onClose,
  workspaceId,
  parentId = null,
  parentName,
}: CreateFolderDialogProps) {
  const vm = useCreateFolderDialog({ isOpen, onClose, workspaceId, parentId });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
              <FolderPlus className="h-5 w-5 text-primary-500" />
            </div>
            <div>
              <DialogTitle>Create Folder</DialogTitle>
              {parentName && (
                <DialogDescription>Inside &quot;{parentName}&quot;</DialogDescription>
              )}
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={vm.handleSubmit}>
          <DialogBody>
            <div className="space-y-5">
              {/* Name input */}
              <FormField id="folder-name" label="Folder Name">
                <Input
                  id="folder-name"
                  type="text"
                  placeholder="Enter folder name"
                  value={vm.name}
                  onChange={vm.handleNameChange}
                  error={vm.displayError || undefined}
                  autoFocus
                />
              </FormField>

              {/* Color picker — Label에 htmlFor가 필요한 단일 컨트롤이 아니라 group이므로
                  FormField 대신 직접 Label 사용 */}
              <div className="space-y-2">
                <Label>Color (optional)</Label>
                <ColorPicker value={vm.color} onChange={vm.setColor} />
              </div>

              <div className="space-y-2">
                <Label>Icon (optional)</Label>
                <IconPicker value={vm.icon} onChange={vm.setIcon} />
              </div>
            </div>
          </DialogBody>

          <DialogFooter>
            <FormDialogActions
              cancelText="Cancel"
              submitText="Create Folder"
              isLoading={vm.isLoading}
              onCancel={onClose}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});

export default CreateFolderDialog;
