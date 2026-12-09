/**
 * ReactionPicker Component
 * Emoji reaction picker dropdown
 */

import { memo, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { ReactionEmoji } from '@/lib/api/comment';
import { EMOJI_DISPLAY } from '@/lib/api/comment';

export interface ReactionPickerProps {
  onSelect: (emoji: ReactionEmoji) => void;
  onClose: () => void;
}

const REACTION_EMOJIS: ReactionEmoji[] = [
  'thumbsUp',
  'thumbsDown',
  'heart',
  'fire',
  'celebration',
  'thinking',
  'eyes',
  'rocket',
];

export const ReactionPicker = memo(function ReactionPicker({
  onSelect,
  onClose,
}: ReactionPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState(false);

  // Validate emoji data on mount
  useEffect(() => {
    try {
      const hasEmojis = REACTION_EMOJIS.every((e) => !!EMOJI_DISPLAY[e]);
      if (!hasEmojis) setLoadError(true);
    } catch {
      setLoadError(true);
    }
  }, []);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  // Close on escape
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  if (loadError) {
    return (
      <div
        ref={ref}
        className={cn(
          'absolute bottom-full left-0 mb-1 z-50',
          'rounded-lg border border-[var(--color-border)]',
          'bg-[var(--color-surface)] px-3 py-2 shadow-lg text-xs text-[var(--color-text-tertiary)]'
        )}
      >
        —
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cn(
        'absolute bottom-full left-0 mb-1 z-50',
        'flex gap-1 rounded-lg border border-[var(--color-border)]',
        'bg-[var(--color-surface)] p-1.5 shadow-lg',
        'animate-in fade-in-0 zoom-in-95'
      )}
    >
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          onClick={() => onSelect(emoji)}
          className={cn(
            'flex items-center justify-center w-8 h-8 rounded-md',
            'text-lg transition-all',
            'hover:bg-[var(--color-hover)] hover:scale-110',
            'focus:outline-none'
          )}
          title={emoji}
          aria-label={`React with ${emoji}`}
        >
          {EMOJI_DISPLAY[emoji] ?? emoji}
        </button>
      ))}
    </div>
  );
});

export default ReactionPicker;
