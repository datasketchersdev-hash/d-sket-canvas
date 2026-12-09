/**
 * TipTapEditor — WYSIWYG 마크다운 에디터 컴포넌트 (#946)
 *
 * - StarterKit: Bold, Italic, Strike, Code, CodeBlock, Heading, Lists, Blockquote 등
 * - BubbleMenu: 텍스트 선택 시 포맷팅 툴바
 * - Slash Commands: `/` 입력 시 명령어 드롭다운
 * - Markdown import/export: tiptap-markdown 사용
 * - 모바일: nodrag/nowheel 클래스 적용
 */

import {
  EditorContent,
} from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  Bold, Italic, Strikethrough, Code, Link2,
  Heading1, Heading2, Heading3,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@d-sket/design-system';
import { Button } from '@d-sket/design-system';
import { useTipTapEditor } from './useTipTapEditor';

// ── TipTapEditor Component ───────────────────────────────────────────────────

interface TipTapEditorProps {
  content: string;
  onChange: (markdown: string) => void;
  onBlur: () => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  placeholder?: string;
  className?: string;
}

export function TipTapEditor({
  content,
  onChange,
  onBlur,
  onKeyDown,
  placeholder = '내용을 입력하거나 / 를 눌러 명령어를 사용하세요',
  className,
}: TipTapEditorProps) {
  const {
    editorRef,
    editor,
    linkDialogOpen,
    setLinkDialogOpen,
    linkInputValue,
    setLinkInputValue,
    setLink,
    applyLink,
  } = useTipTapEditor({ content, onChange, onBlur, onKeyDown, placeholder });

  if (!editor) return null;

  return (
    <div
      ref={editorRef}
      className={cn('nodrag nowheel flex h-full flex-col gap-1', className)}
    >
      {/* Bubble Menu — 텍스트 선택 시 표시 */}
      <BubbleMenu
        editor={editor}
        appendTo={() => document.body}
        className="flex items-center gap-0.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-lg p-1"
        aria-label="텍스트 서식 도구"
        role="toolbar"
      >
        {[
          {
            label: 'Bold',
            icon: <Bold className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleBold().run(),
            isActive: editor.isActive('bold'),
          },
          {
            label: 'Italic',
            icon: <Italic className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleItalic().run(),
            isActive: editor.isActive('italic'),
          },
          {
            label: 'Strikethrough',
            icon: <Strikethrough className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleStrike().run(),
            isActive: editor.isActive('strike'),
          },
          {
            label: 'Code',
            icon: <Code className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleCode().run(),
            isActive: editor.isActive('code'),
          },
          { type: 'separator' as const },
          {
            label: 'H1',
            icon: <Heading1 className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
            isActive: editor.isActive('heading', { level: 1 }),
          },
          {
            label: 'H2',
            icon: <Heading2 className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
            isActive: editor.isActive('heading', { level: 2 }),
          },
          {
            label: 'H3',
            icon: <Heading3 className="h-3.5 w-3.5" />,
            action: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
            isActive: editor.isActive('heading', { level: 3 }),
          },
          { type: 'separator' as const },
          {
            label: 'Link',
            icon: <Link2 className="h-3.5 w-3.5" />,
            action: setLink,
            isActive: editor.isActive('link'),
          },
        ].map((item, i) => {
          if ('type' in item) {
            return <div key={i} className="w-px h-4 bg-[var(--glass-border)] mx-0.5" />;
          }
          return (
            <button
              key={item.label}
              type="button"
              title={item.label}
              onMouseDown={(e) => {
                e.preventDefault();
                item.action();
              }}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded transition-colors',
                'focus-visible:outline-none',
                item.isActive
                  ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
                  : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text-primary)]'
              )}
            >
              {item.icon}
            </button>
          );
        })}
      </BubbleMenu>

      {/* Editor Content */}
      <EditorContent
        editor={editor}
        className="nowheel min-h-0 flex-1 w-full overflow-y-auto text-sm text-[var(--color-text-primary)] [&_.ProseMirror]:outline-none [&_.ProseMirror]:h-full [&_.ProseMirror]:min-h-[60px] [&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)] [&_.ProseMirror_p.is-editor-empty:first-child::before]:text-[var(--color-text-tertiary)] [&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child::before]:float-left [&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0 [&_.ProseMirror]:prose [&_.ProseMirror]:prose-sm [&_.ProseMirror]:dark:prose-invert [&_.ProseMirror]:max-w-none"
      />

      {/* #1002: 링크 삽입 다이얼로그 — window.prompt 대체 */}
      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogContent size="sm" showCloseButton={false} closeOnOutsideClick>
          <DialogHeader>
            <DialogTitle>링크 삽입</DialogTitle>
          </DialogHeader>
          <input
            type="url"
            value={linkInputValue}
            onChange={(e) => setLinkInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
              if (e.key === 'Escape') { e.preventDefault(); setLinkDialogOpen(false); }
            }}
            placeholder="https://example.com"
            autoFocus
            className="input w-full"
          />
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setLinkDialogOpen(false)}>
              취소
            </Button>
            <Button size="sm" onClick={applyLink}>
              {linkInputValue.trim() === '' ? '링크 제거' : '적용'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default TipTapEditor;
