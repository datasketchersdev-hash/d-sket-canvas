/**
 * Canvas element color map
 *
 * Maps numeric color keys ('1'–'6') used in CanvasNode/CanvasEdge data
 * to their hex values.  All three usages (DefaultEdge, Editor MiniMap,
 * transformers) must reference this single source-of-truth.
 *
 * Color scale:
 *  1 → red-400    (#f87171)
 *  2 → orange-400 (#fb923c)
 *  3 → yellow-400 (#facc15)
 *  4 → green-400  (#4ade80)
 *  5 → blue-400   (#60a5fa)
 *  6 → purple-400 (#c084fc)
 */
export const CANVAS_COLOR_MAP: Record<string, string> = {
  '1': '#f87171', // red-400
  '2': '#fb923c', // orange-400
  '3': '#facc15', // yellow-400
  '4': '#4ade80', // green-400
  '5': '#60a5fa', // blue-400
  '6': '#c084fc', // purple-400
};

/** Fallback color for unknown/missing color keys */
export const CANVAS_COLOR_FALLBACK = '#8b949e';

/**
 * Resolve a canvas color key to its hex value.
 * Returns `fallback` (default: undefined) when the key is absent.
 */
export function resolveCanvasColor(
  key: string | undefined | null,
  fallback?: string
): string | undefined {
  if (!key) return fallback;
  return CANVAS_COLOR_MAP[key] ?? fallback;
}
