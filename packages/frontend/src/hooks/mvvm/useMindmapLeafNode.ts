import { useTranslation } from 'react-i18next';

export function useMindmapLeafNode() {
  const { t } = useTranslation('canvas');
  return { t };
}
