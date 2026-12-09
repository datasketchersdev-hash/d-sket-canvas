/**
 * useTemplatePickerModal — ViewModel for TemplatePickerModal (#1229)
 *
 * Extracts loading/upgrade/error state and all action callbacks
 * from TemplatePickerModal.
 */
import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { createFromTemplate } from '@/lib/api/canvas';
import type { CanvasTemplate } from '@/types/export';
import { loggers } from '@/lib/logger';

export interface UseTemplatePickerModalOptions {
  onClose: () => void;
  onCreateBlank: () => void;
  onCreated?: (canvasId: string) => void;
}

export function useTemplatePickerModal({
  onClose,
  onCreateBlank,
  onCreated,
}: UseTemplatePickerModalOptions) {
  const navigate = useNavigate();
  const { t } = useTranslation('canvas');

  const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);
  const [upgradeTemplate, setUpgradeTemplate] = useState<CanvasTemplate | null>(null);
  const [createError, setCreateError] = useState<CanvasTemplate | null>(null);

  const handleUseTemplate = useCallback(
    async (template: CanvasTemplate) => {
      if (template.isPremium) {
        setUpgradeTemplate(template);
        return;
      }

      setCreateError(null);
      setLoadingTemplateId(template.id);
      try {
        const canvas = await createFromTemplate(template.id);
        onClose();
        if (onCreated) {
          onCreated(canvas.id);
        } else {
          navigate(`/canvas/${canvas.id}`);
        }
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 403) {
          setUpgradeTemplate(template);
        } else {
          loggers.canvas.error('Template creation failed:', err);
          setCreateError(template);
        }
      } finally {
        setLoadingTemplateId(null);
      }
    },
    [navigate, onClose, onCreated],
  );

  const handleRetry = useCallback(() => {
    if (createError) {
      const template = createError;
      setCreateError(null);
      handleUseTemplate(template);
    }
  }, [createError, handleUseTemplate]);

  const handleCreateBlank = useCallback(() => {
    onClose();
    onCreateBlank();
  }, [onClose, onCreateBlank]);

  const handleUpgrade = useCallback(() => {
    onClose();
    navigate('/billing');
  }, [onClose, navigate]);

  return {
    t,
    loadingTemplateId,
    upgradeTemplate,
    setUpgradeTemplate,
    createError,
    handleUseTemplate,
    handleRetry,
    handleCreateBlank,
    handleUpgrade,
  };
}
