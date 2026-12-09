/**
 * useFileNode — ViewModel for FileNode (#1231)
 *
 * Combines useFileNodeUtils (file metadata + handlers) and
 * useTranslation into a single ViewModel hook.
 */
import { useTranslation } from 'react-i18next';
import type { NodeProps } from '@xyflow/react';

import type { CanvasNode } from '@/types';
import { useFileNodeUtils } from '@/hooks/mvvm/useFileNodeUtils';

export function useFileNode({ id, data }: Pick<NodeProps<CanvasNode>, 'id' | 'data'>) {
  const { t } = useTranslation('canvas');
  const utils = useFileNodeUtils({ id, data });
  return { t, ...utils };
}
