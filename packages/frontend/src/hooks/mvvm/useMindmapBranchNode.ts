/**
 * useMindmapBranchNode — ViewModel for MindmapBranchNode (#1239)
 */
import { useTranslation } from 'react-i18next';

export function useMindmapBranchNode() {
  const { t } = useTranslation('canvas');
  return { t };
}
