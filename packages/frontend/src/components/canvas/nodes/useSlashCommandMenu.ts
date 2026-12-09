/**
 * useSlashCommandMenu — ViewModel for SlashCommandMenu (#1242)
 *
 * Extracts keyboard navigation state and imperative handle logic
 * from the SlashCommandMenu component.
 */
import { useEffect, useImperativeHandle, useState, type KeyboardEvent } from 'react';
import type { SlashCommandItem, SlashCommandMenuRef } from './SlashCommandMenu';

export function useSlashCommandMenu(
  items: SlashCommandItem[],
  command: (item: SlashCommandItem) => void,
  ref: React.ForwardedRef<SlashCommandMenuRef>,
) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  useImperativeHandle(ref, () => ({
    onKeyDown({ event }: { event: KeyboardEvent }) {
      if (event.key === 'ArrowUp') {
        setSelectedIndex((i) => (i + items.length - 1) % items.length);
        return true;
      }
      if (event.key === 'ArrowDown') {
        setSelectedIndex((i) => (i + 1) % items.length);
        return true;
      }
      if (event.key === 'Enter') {
        if (items[selectedIndex]) command(items[selectedIndex]);
        return true;
      }
      return false;
    },
  }));

  return { selectedIndex };
}
