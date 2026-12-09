/**
 * Shared color utilities for canvas nodes.
 *
 * Dark mode text note: dark:bg-*-950/30 is a very dark background,
 * so dark:text-*-100 (light text) is correct for dark mode.
 * Light mode uses bg-*-50 (light background) with text-*-900 (dark text).
 * Both modes use explicit per-color text classes to avoid being overridden
 * by the global --color-text-primary CSS variable.
 */

/**
 * Standard node color mapping (TextNode, FileNode, LinkNode, EmbedNode style).
 * Provides border + light bg + text colors for light/dark mode.
 */
export const NODE_COLOR_CLASSES: Record<string, string> = {
  '1': 'border-red-400 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-100',
  '2': 'border-orange-400 bg-orange-50 text-orange-900 dark:bg-orange-950/30 dark:text-orange-100',
  '3': 'border-yellow-400 bg-yellow-50 text-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-100',
  '4': 'border-green-400 bg-green-50 text-green-900 dark:bg-green-950/30 dark:text-green-100',
  '5': 'border-blue-400 bg-blue-50 text-blue-900 dark:bg-blue-950/30 dark:text-blue-100',
  '6': 'border-purple-400 bg-purple-50 text-purple-900 dark:bg-purple-950/30 dark:text-purple-100',
};

/**
 * Sticky note color mapping (more saturated, post-it style).
 * Provides bg + border + text colors for light/dark mode.
 *
 * Dark mode: bg-*-900/50 produces a dark colored background,
 * so text-*-100 (light text) is appropriate.
 * Light mode: bg-*-200 (light background) with text-*-900 (dark text).
 */
export const STICKY_COLOR_CLASSES: Record<string, string> = {
  '1': 'bg-red-200 border-red-300 text-red-900 dark:bg-red-900/50 dark:border-red-700 dark:text-red-100',
  '2': 'bg-orange-200 border-orange-300 text-orange-900 dark:bg-orange-900/50 dark:border-orange-700 dark:text-orange-100',
  '3': 'bg-yellow-200 border-yellow-300 text-yellow-900 dark:bg-yellow-900/50 dark:border-yellow-700 dark:text-yellow-100',
  '4': 'bg-green-200 border-green-300 text-green-900 dark:bg-green-900/50 dark:border-green-700 dark:text-green-100',
  '5': 'bg-blue-200 border-blue-300 text-blue-900 dark:bg-blue-900/50 dark:border-blue-700 dark:text-blue-100',
  '6': 'bg-purple-200 border-purple-300 text-purple-900 dark:bg-purple-900/50 dark:border-purple-700 dark:text-purple-100',
};

/**
 * Group node color mapping — separate border/bg/label segments.
 */
export const GROUP_COLOR_CLASSES: Record<string, { border: string; bg: string; label: string }> = {
  '1': { border: 'border-red-400',    bg: 'bg-red-50/50 dark:bg-red-950/20',    label: 'bg-red-400 text-white' },
  '2': { border: 'border-orange-400', bg: 'bg-orange-50/50 dark:bg-orange-950/20', label: 'bg-orange-400 text-white' },
  '3': { border: 'border-yellow-400', bg: 'bg-yellow-50/50 dark:bg-yellow-950/20', label: 'bg-yellow-400 text-gray-900' },
  '4': { border: 'border-green-400',  bg: 'bg-green-50/50 dark:bg-green-950/20',  label: 'bg-green-400 text-white' },
  '5': { border: 'border-blue-400',   bg: 'bg-blue-50/50 dark:bg-blue-950/20',   label: 'bg-blue-400 text-white' },
  '6': { border: 'border-purple-400', bg: 'bg-purple-50/50 dark:bg-purple-950/20', label: 'bg-purple-400 text-white' },
};

export const GROUP_DEFAULT_COLORS = {
  border: 'border-[var(--color-border)]',
  bg: 'bg-surface/50',
  label: 'bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)]',
};

/**
 * Returns the full Tailwind class string for a standard node color.
 *
 * @param color - Color index string ('1'–'6') from node data.
 * @param fallback - Class string to use when color is undefined/unrecognized.
 */
export function getNodeColorClass(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  return NODE_COLOR_CLASSES[color] ?? fallback;
}

/**
 * Returns the full Tailwind class string for a sticky note color.
 * Defaults to yellow ('3') if color is undefined.
 *
 * @param color - Color index string ('1'–'6') from node data.
 */
export function getStickyColorClass(color: string | undefined): string {
  return STICKY_COLOR_CLASSES[color ?? '3'] ?? (STICKY_COLOR_CLASSES['3'] as string);
}

/**
 * Returns the border/bg/label segments for a group node color.
 * Falls back to GROUP_DEFAULT_COLORS if color is undefined/unrecognized.
 *
 * @param color - Color index string ('1'–'6') from node data.
 */
export function getGroupColorClasses(
  color: string | undefined
): { border: string; bg: string; label: string } {
  if (!color) return GROUP_DEFAULT_COLORS;
  return GROUP_COLOR_CLASSES[color] ?? GROUP_DEFAULT_COLORS;
}
