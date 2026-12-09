/**
 * useMindmapRootNode — ViewModel for MindmapRootNode (#1243)
 */
import { useTranslation } from 'react-i18next';

export function useMindmapRootNode() {
  const { t } = useTranslation('canvas');
  return { t };
}
