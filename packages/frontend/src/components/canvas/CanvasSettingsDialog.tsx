/**
 * Canvas Settings Dialog Component
 * Modal dialog for editing canvas settings (name, grid settings)
 */

import { memo } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@d-sket/design-system';
import { X, Settings, Grid3X3, Save, Map, PlayCircle } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { Label } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { Switch } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import { resolveShowMinimapSetting } from '@/lib/canvasUiDefaults';
import type { CanvasSettings } from '@/types';
import { useCanvasSettingsDialog } from './useCanvasSettingsDialog';

export interface CanvasSettingsDialogProps {
  canvasName: string;
  settings: CanvasSettings;
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, settings: CanvasSettings) => void;
  /** #1019: 온보딩 튜토리얼 다시 보기 */
  onReplayTutorial?: () => void;
}

// Grid size options
const GRID_SIZES = [10, 15, 20, 25, 30, 40, 50];

/**
 * Canvas Settings Dialog
 */
export const CanvasSettingsDialog = memo(function CanvasSettingsDialog({
  canvasName,
  settings,
  isOpen,
  onClose,
  onSave,
  onReplayTutorial,
}: CanvasSettingsDialogProps) {
  const {
    t,
    name,
    setName,
    localSettings,
    setLocalSettings,
    isSaving,
    handleSave,
    handleClose,
  } = useCanvasSettingsDialog({ canvasName, settings, isOpen, onClose, onSave });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent size="lg" showCloseButton={false}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
                <Settings className="h-5 w-5 text-primary-500" />
              </div>
              <div>
                <DialogTitle className="text-lg font-semibold text-[var(--color-text-primary)]">
                  {t('settings.title')}
                </DialogTitle>
                <DialogDescription className="text-sm text-[var(--color-text-secondary)]">
                  {t('settings.description')}
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                className="rounded-lg p-2 hover:bg-[var(--color-hover)] transition-colors"
                aria-label={t('settings.close')}
                disabled={isSaving}
              >
                <X className="h-5 w-5 text-[var(--color-text-tertiary)]" />
              </button>
            </DialogClose>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Canvas Name */}
            <div>
              <Label className="text-sm mb-2 block">{t('settings.canvasName')}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('settings.canvasNamePlaceholder')}
                disabled={isSaving}
                maxLength={100}
              />
            </div>

            {/* Grid Settings */}
            <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Grid3X3 className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                <h3 className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('settings.grid.title')}
                </h3>
              </div>

              {/* Enable Grid */}
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm">{t('settings.grid.showGrid')}</Label>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {t('settings.grid.showGridDesc')}
                  </p>
                </div>
                <Switch
                  checked={localSettings.gridEnabled}
                  onCheckedChange={(checked) =>
                    setLocalSettings((prev) => ({ ...prev, gridEnabled: checked }))
                  }
                  disabled={isSaving}
                />
              </div>

              {/* Snap to Grid */}
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm">{t('settings.grid.snapToGrid')}</Label>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {t('settings.grid.snapToGridDesc')}
                  </p>
                </div>
                <Switch
                  checked={localSettings.snapToGrid}
                  onCheckedChange={(checked) =>
                    setLocalSettings((prev) => ({ ...prev, snapToGrid: checked }))
                  }
                  disabled={isSaving}
                />
              </div>

              {/* Grid Size */}
              <div>
                <Label className="text-sm mb-2 block">{t('settings.grid.gridSize')}</Label>
                <div className="flex gap-2 flex-wrap">
                  {GRID_SIZES.map((size) => (
                    <button
                      key={size}
                      onClick={() =>
                        setLocalSettings((prev) => ({ ...prev, gridSize: size }))
                      }
                      disabled={isSaving}
                      className={cn(
                        'px-3 py-1.5 text-sm rounded-lg border transition-all',
                        localSettings.gridSize === size
                          ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                          : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-button-selected-border)]'
                      )}
                    >
                      {size}px
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Minimap Settings */}
            <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Map className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                <h3 className="text-sm font-medium text-[var(--color-text-primary)]">
                  {t('settings.minimap.title')}
                </h3>
              </div>

              {/* Show Minimap */}
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm">{t('settings.minimap.showMinimap')}</Label>
                  <p className="text-xs text-[var(--color-text-tertiary)]">
                    {t('settings.minimap.showMinimapDesc')}
                  </p>
                </div>
                <Switch
                  checked={resolveShowMinimapSetting(localSettings.showMinimap)}
                  onCheckedChange={(checked) =>
                    setLocalSettings((prev) => ({ ...prev, showMinimap: checked }))
                  }
                  disabled={isSaving}
                />
              </div>
            </div>

          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] px-6 py-4">
            {/* #1019: 온보딩 튜토리얼 재진입 */}
            {onReplayTutorial ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { onReplayTutorial(); onClose(); }}
                disabled={isSaving}
                className="text-[var(--color-text-secondary)] gap-1.5"
              >
                <PlayCircle className="h-4 w-4" />
                {t('settings.replayTutorial', '튜토리얼 다시 보기')}
              </Button>
            ) : <span />}
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={handleClose} disabled={isSaving}>
                {t('settings.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={handleSave}
                disabled={!name.trim() || isSaving}
                isLoading={isSaving}
              >
                <Save className="h-4 w-4 mr-1.5" />
                {t('settings.saveChanges')}
              </Button>
            </div>
          </div>
        </DialogContent>
    </Dialog>
  );
});

export default CanvasSettingsDialog;
