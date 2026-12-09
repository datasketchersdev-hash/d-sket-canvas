import type { CanvasSettings } from '@/types';

export const DEFAULT_SHOW_MINIMAP = false;

export function resolveShowMinimapSetting(
  showMinimap: CanvasSettings['showMinimap'],
): boolean {
  return typeof showMinimap === 'boolean' ? showMinimap : DEFAULT_SHOW_MINIMAP;
}
