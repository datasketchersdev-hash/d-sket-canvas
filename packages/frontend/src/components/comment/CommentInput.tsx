/**
 * CommentInput Component
 * Text input for creating comments with @mention autocomplete
 */

import { memo, useState, useCallback, useRef, useEffect, type KeyboardEvent } from 'react';
import { Send, AtSign, Paperclip, X as XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { Avatar, AvatarImage, AvatarFallback, getInitials } from '@d-sket/design-system';
import { logger } from '@/lib/logger';

export interface MentionUser {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

/** #1043: Pending attachment before upload */
interface PendingAttachment {
  file: File;
  previewUrl: string;
}

export interface CommentInputProps {
  placeholder?: string;
  autoFocus?: boolean;
  isLoading?: boolean;
  onSubmit: (content: string, attachments?: File[]) => Promise<void>;
  onCancel?: () => void;
  mentionUsers?: MentionUser[];
  className?: string;
}

export const CommentInput = memo(function CommentInput({
  placeholder = 'Write a comment...',
  autoFocus = false,
  isLoading = false,
  onSubmit,
  onCancel,
  mentionUsers = [],
  className,
}: CommentInputProps) {
  const [content, setContent] = useState('');
  const [showMentions, setShowMentions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  const [mentionStartPos, setMentionStartPos] = useState(-1);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mentionListRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter users by mention query
  const filteredUsers = mentionUsers.filter(
    (user) =>
      user.name.toLowerCase().includes(mentionQuery.toLowerCase()) ||
      user.email.toLowerCase().includes(mentionQuery.toLowerCase())
  );

  // Handle text change
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      const cursorPos = e.target.selectionStart;
      setContent(value);

      // Check for @ mention trigger
      const textBeforeCursor = value.slice(0, cursorPos);
      const lastAtIndex = textBeforeCursor.lastIndexOf('@');

      if (lastAtIndex !== -1) {
        const textAfterAt = textBeforeCursor.slice(lastAtIndex + 1);
        // Check if there's a space between @ and cursor (means mention is complete)
        if (!textAfterAt.includes(' ') && !textAfterAt.includes('\n')) {
          setShowMentions(true);
          setMentionQuery(textAfterAt);
          setMentionStartPos(lastAtIndex);
          setSelectedMentionIndex(0);
          return;
        }
      }

      setShowMentions(false);
      setMentionQuery('');
      setMentionStartPos(-1);
    },
    []
  );

  // Handle keyboard navigation in mention dropdown
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (showMentions && filteredUsers.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedMentionIndex((prev) =>
            prev < filteredUsers.length - 1 ? prev + 1 : prev
          );
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedMentionIndex((prev) => (prev > 0 ? prev - 1 : prev));
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          const selectedUser = filteredUsers[selectedMentionIndex];
          if (selectedUser) selectMention(selectedUser);
        } else if (e.key === 'Escape') {
          setShowMentions(false);
        }
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape' && onCancel) {
        onCancel();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleSubmit/selectMention은 아래에서 정의되어 TDZ. 재배치는 큰 구조 변경 필요.
    [showMentions, filteredUsers, selectedMentionIndex, onCancel]
  );

  // Select a mention from dropdown
  const selectMention = useCallback(
    (user: MentionUser) => {
      if (mentionStartPos === -1) return;

      const beforeMention = content.slice(0, mentionStartPos);
      const afterMention = content.slice(
        mentionStartPos + mentionQuery.length + 1
      );
      const newContent = `${beforeMention}@${user.name} ${afterMention}`;

      setContent(newContent);
      setShowMentions(false);
      setMentionQuery('');
      setMentionStartPos(-1);

      // Focus textarea and move cursor after mention
      setTimeout(() => {
        if (textareaRef.current) {
          const newCursorPos = beforeMention.length + user.name.length + 2;
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
        }
      }, 0);
    },
    [content, mentionStartPos, mentionQuery]
  );

  // Handle form submit
  const handleSubmit = useCallback(async () => {
    if ((!content.trim() && attachments.length === 0) || isLoading) return;

    try {
      const files = attachments.length > 0 ? attachments.map((a) => a.file) : undefined;
      await onSubmit(content.trim(), files);
      setContent('');
      // #1043: Revoke preview URLs and clear attachments
      attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
      setAttachments([]);
    } catch (error) {
      logger.error('Failed to submit comment:', error);
    }
  }, [content, attachments, isLoading, onSubmit]);

  // #1043: File attachment handlers
  const handleFileSelect = useCallback((files: FileList | null) => {
    if (!files) return;
    const MAX_SIZE = 2 * 1024 * 1024; // 2MB
    const newAttachments: PendingAttachment[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_SIZE) {
        logger.warn(`File ${file.name} exceeds 2MB limit`);
        continue;
      }
      newAttachments.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    setAttachments((prev) => [...prev, ...newAttachments]);
  }, []);

  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => {
      const removed = prev[index];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [content]);

  // Scroll selected mention into view
  useEffect(() => {
    if (mentionListRef.current && showMentions) {
      const selectedEl = mentionListRef.current.children[selectedMentionIndex] as HTMLElement;
      if (selectedEl) {
        selectedEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedMentionIndex, showMentions]);

  return (
    <div className={cn('relative', className)}>
      <div
        className={cn(
          'relative rounded-lg border border-[var(--color-border)]',
          'bg-[var(--color-surface)] transition-colors',
          'focus-within:border-[var(--color-border-strong)]'
        )}
      >
        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          disabled={isLoading}
          data-testid="comment-input"
          className={cn(
            'w-full resize-none rounded-lg bg-transparent',
            'px-3 py-2 pr-12 text-sm text-[var(--color-text-primary)]',
            'placeholder:text-[var(--color-text-tertiary)]',
            'focus:outline-none',
            'min-h-[40px] max-h-[200px]'
          )}
          rows={1}
        />

        {/* #1043: Attachment previews */}
        {attachments.length > 0 && (
          <div className="flex gap-1.5 px-2 pb-1 pt-0.5 flex-wrap">
            {attachments.map((att, i) => (
              <div key={att.previewUrl} className="relative group">
                {att.file.type.startsWith('image/') ? (
                  <img src={att.previewUrl} alt={att.file.name} className="h-12 w-12 rounded object-cover border border-[var(--color-border)]" />
                ) : (
                  <div className="h-12 w-12 rounded bg-[var(--color-background-secondary)] border border-[var(--color-border)] flex items-center justify-center">
                    <Paperclip className="h-4 w-4 text-[var(--color-text-tertiary)]" />
                  </div>
                )}
                <button
                  onClick={() => removeAttachment(i)}
                  className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-red-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label={`Remove ${att.file.name}`}
                >
                  <XIcon className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="absolute bottom-1 right-1 flex items-center gap-1">
          {/* #1043: File attach button */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.doc,.docx"
            multiple
            className="hidden"
            onChange={(e) => handleFileSelect(e.target.files)}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            title="Attach file (max 2MB)"
          >
            <Paperclip className="h-4 w-4 text-[var(--color-text-tertiary)]" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              // Insert @ at cursor position
              if (textareaRef.current) {
                const pos = textareaRef.current.selectionStart;
                const newContent =
                  content.slice(0, pos) + '@' + content.slice(pos);
                setContent(newContent);
                setTimeout(() => {
                  textareaRef.current?.focus();
                  textareaRef.current?.setSelectionRange(pos + 1, pos + 1);
                }, 0);
              }
            }}
            disabled={isLoading}
            title="Mention someone (@)"
          >
            <AtSign className="h-4 w-4 text-[var(--color-text-tertiary)]" />
          </Button>
          <Button
            variant="primary"
            size="icon-sm"
            onClick={handleSubmit}
            disabled={(!content.trim() && attachments.length === 0) || isLoading}
            isLoading={isLoading}
            title="Send (Enter)"
            data-testid="comment-submit-btn"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Mention dropdown */}
      {showMentions && filteredUsers.length > 0 && (
        <div
          ref={mentionListRef}
          className={cn(
            'absolute bottom-full left-0 right-0 mb-1 z-50',
            'max-h-[200px] overflow-y-auto',
            'rounded-lg border border-[var(--color-border)]',
            'bg-[var(--color-surface)] shadow-lg',
            'animate-in fade-in-0 slide-in-from-bottom-2'
          )}
        >
          {filteredUsers.map((user, index) => (
            <button
              key={user.id}
              onClick={() => selectMention(user)}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left',
                'transition-colors',
                index === selectedMentionIndex
                  ? 'bg-[var(--color-hover)]'
                  : 'hover:bg-[var(--color-hover)]'
              )}
            >
              <Avatar size="sm">
                <AvatarImage src={user.avatarUrl} alt={user.name} />
                <AvatarFallback>{getInitials(user.name)}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">
                  {user.name}
                </p>
                <p className="text-xs text-[var(--color-text-tertiary)] truncate">
                  {user.email}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Empty state for mention dropdown */}
      {showMentions && mentionQuery && filteredUsers.length === 0 && (
        <div
          className={cn(
            'absolute bottom-full left-0 right-0 mb-1 z-50',
            'rounded-lg border border-[var(--color-border)]',
            'bg-[var(--color-surface)] p-3 shadow-lg'
          )}
        >
          <p className="text-sm text-[var(--color-text-tertiary)] text-center">
            No users found
          </p>
        </div>
      )}
    </div>
  );
});

export default CommentInput;
