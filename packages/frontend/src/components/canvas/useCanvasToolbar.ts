import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReactFlow } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';

import { useCanvasStore } from '@/store/canvasStore';
import { useParticipants, useIsCollaborationConnected } from '@/store/collaborationStore';
import { updateCanvas as updateCanvasApi } from '@/lib/api/canvas';
import { toast } from '@/hooks/mvvm/useToastVM';
import { logger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';
import { isGuestCanvasId } from '@/lib/guestCanvas';

export function useCanvasToolbar({
  canvasId,
  onSave,
}: {
  canvasId: string;
  onSave?: () => void;
}) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const { fitView } = useReactFlow();

  const canvasName = useCanvasStore(state => state.canvasName);
  const setCanvasName = useCanvasStore(state => state.setCanvasName);
  const isSaving = useCanvasStore(state => state.isSaving);
  const lastSavedAt = useCanvasStore(state => state.lastSavedAt);
  const participants = useParticipants();
  const isConnected = useIsCollaborationConnected();
  const isGuestMode = isGuestCanvasId(canvasId);

  const handleBack = useCallback(() => {
    navigate('/');
  }, [navigate]);

  const handleFitView = useCallback(() => {
    fitView({ padding: 0.2, duration: 300 });
  }, [fitView]);

  // Rename mutation with optimistic update
  const renameMutation = useMutation({
    mutationFn: (newName: string) => (
      isGuestMode ? Promise.resolve({ name: newName }) : updateCanvasApi(canvasId, { name: newName })
    ),
    onMutate: async (newName) => {
      const previousName = canvasName;
      setCanvasName(newName);
      return { previousName };
    },
    onError: (error, _variables, context) => {
      if (context?.previousName) {
        setCanvasName(context.previousName);
      }
      logger.error('Failed to rename canvas:', error);
      toast.error(t('error.failedToRename'), getErrorMessage(error));
    },
    onSuccess: () => {
      if (onSave) {
        onSave();
      }
    },
  });

  // Format last saved time - memoized
  const lastSavedText = useMemo(() => {
    if (isSaving) return t('toolbar.saving');
    if (!lastSavedAt) return t('toolbar.notSavedYet');

    const date = new Date(lastSavedAt);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return t('toolbar.savedJustNow');
    if (diffMins < 60) return t('toolbar.savedMinutesAgo', { count: diffMins });

    return t('toolbar.savedAt', { time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  }, [isSaving, lastSavedAt, t]);

  return {
    t,
    canvasName,
    isSaving,
    participants,
    isConnected,
    isGuestMode,
    handleBack,
    handleFitView,
    renameMutation,
    lastSavedText,
  };
}
