import { useState, useRef, useEffect } from 'react';
import { Edit2 } from 'lucide-react';

interface EditableTextProps {
  value: string;
  onSave: (newValue: string) => Promise<void>;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  disabled?: boolean;
}

export function EditableText({
  value,
  onSave,
  placeholder = '',
  maxLength = 100,
  className = '',
  disabled = false,
}: EditableTextProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [inputValue, setInputValue] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Update input value when prop changes
  useEffect(() => {
    setInputValue(value);
  }, [value]);

  const enterEditMode = () => {
    if (disabled) return;
    setIsEditing(true);
    setInputValue(value);
  };

  const exitEditMode = () => {
    setIsEditing(false);
    setInputValue(value);
  };

  const handleSave = async () => {
    const trimmedValue = inputValue.trim();

    // Reject empty names
    if (!trimmedValue) {
      setInputValue(value);
      setIsEditing(false);
      return;
    }

    // No change, just exit
    if (trimmedValue === value) {
      setIsEditing(false);
      return;
    }

    try {
      setIsSaving(true);
      await onSave(trimmedValue);
      setIsEditing(false);
    } catch (_error) {
      // Error is handled by parent mutation
      setInputValue(value);
      setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      exitEditMode();
    }
  };

  // Auto-focus and select text when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={isSaving}
        className={`
          ${className}
          bg-[var(--color-surface-secondary)]
          border border-[var(--color-border-primary)]
          rounded px-2 py-1
          focus:outline-none[var(--color-border-focus)]
          disabled:opacity-50 disabled:cursor-not-allowed
        `}
      />
    );
  }

  return (
    <div
      onClick={enterEditMode}
      className={`
        ${className}
        group cursor-pointer
        flex min-w-0 items-center gap-2
        hover:opacity-80 transition-opacity
      `}
    >
      <span className="min-w-0 truncate">{value}</span>
      <Edit2
        size={14}
        className="shrink-0 opacity-0 group-hover:opacity-50 transition-opacity"
      />
    </div>
  );
}
