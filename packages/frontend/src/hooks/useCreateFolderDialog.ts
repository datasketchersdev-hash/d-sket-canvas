/**
 * useCreateFolderDialog — #1270 MVVM ViewModel
 *
 * CreateFolderDialog 컴포넌트의 비즈니스 로직 캡슐화:
 * - name / color / icon / localError 폼 상태
 * - dialog open 시 폼 리셋 + store error 초기화
 * - handleSubmit: 검증(빈/100자 초과) → createFolder 호출 → onClose
 * - handleNameChange: 입력 + localError 초기화
 * - displayError 파생 (localError || store.error)
 *
 * View(CreateFolderDialog.tsx) 는 이 훅 결과만 소비.
 */

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';

import { logger } from '@/lib/logger';
import { useFolderStore } from '@/store/folderStore';
import type { CreateFolderDto } from '@/types';

export interface UseCreateFolderDialogOptions {
  isOpen: boolean;
  onClose: () => void;
  workspaceId: string;
  parentId?: string | null;
}

export interface UseCreateFolderDialogResult {
  name: string;
  color: string | undefined;
  setColor: (color: string | undefined) => void;
  icon: string | undefined;
  setIcon: (icon: string | undefined) => void;
  isLoading: boolean;
  displayError: string | null;
  handleNameChange: (e: ChangeEvent<HTMLInputElement>) => void;
  handleSubmit: (e: FormEvent) => Promise<void>;
}

export function useCreateFolderDialog({
  isOpen,
  onClose,
  workspaceId,
  parentId = null,
}: UseCreateFolderDialogOptions): UseCreateFolderDialogResult {
  const { createFolder, isLoading, error, setError } = useFolderStore();

  const [name, setName] = useState('');
  const [color, setColor] = useState<string | undefined>(undefined);
  const [icon, setIcon] = useState<string | undefined>(undefined);
  const [localError, setLocalError] = useState<string | null>(null);

  // Reset form when dialog opens
  useEffect(() => {
    if (isOpen) {
      setName('');
      setColor(undefined);
      setIcon(undefined);
      setLocalError(null);
      setError(null);
    }
  }, [isOpen, setError]);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();

      const trimmedName = name.trim();
      if (!trimmedName) {
        setLocalError('Folder name is required');
        return;
      }

      if (trimmedName.length > 100) {
        setLocalError('Folder name must be 100 characters or less');
        return;
      }

      try {
        const dto: CreateFolderDto = {
          name: trimmedName,
          parentId: parentId || undefined,
          color,
          icon,
        };

        await createFolder(workspaceId, dto);
        onClose();
      } catch (err) {
        // Error is handled by the store
        logger.error('Failed to create folder:', err);
      }
    },
    [name, parentId, color, icon, workspaceId, createFolder, onClose],
  );

  const handleNameChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
    setLocalError(null);
  }, []);

  const displayError = localError || error;

  return {
    name,
    color,
    setColor,
    icon,
    setIcon,
    isLoading,
    displayError,
    handleNameChange,
    handleSubmit,
  };
}
