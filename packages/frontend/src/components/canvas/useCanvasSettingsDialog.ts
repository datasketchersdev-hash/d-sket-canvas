import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { CanvasSettings } from '@/types';

export function useCanvasSettingsDialog({
  canvasName,
  settings,
  isOpen,
  onClose,
  onSave,
}: {
  canvasName: string;
  settings: CanvasSettings;
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, settings: CanvasSettings) => void;
}) {
  const { t } = useTranslation('canvas');
  const [name, setName] = useState(canvasName);
  const [localSettings, setLocalSettings] = useState<CanvasSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen) {
      setName(canvasName);
      setLocalSettings(settings);
    }
  }, [isOpen, canvasName, settings]);

  const handleSave = useCallback(async () => {
    if (!name.trim()) return;

    setIsSaving(true);
    try {
      await onSave(name.trim(), localSettings);
      onClose();
    } finally {
      setIsSaving(false);
    }
  }, [name, localSettings, onSave, onClose]);

  const handleClose = useCallback(() => {
    if (!isSaving) {
      onClose();
    }
  }, [isSaving, onClose]);

  return {
    t,
    name,
    setName,
    localSettings,
    setLocalSettings,
    isSaving,
    handleSave,
    handleClose,
  };
}
