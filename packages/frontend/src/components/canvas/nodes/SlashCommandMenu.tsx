/* eslint-disable react-refresh/only-export-components -- 비-component export 포함; file 분리는 GitLab #1311 Phase-B5 */
/**
 * SlashCommandMenu — TipTap 슬래시 명령어 드롭다운 (#946)
 * @tiptap/suggestion 의 render() 에서 ReactRenderer로 마운트됨
 */
import {
  forwardRef,
  type KeyboardEvent,
} from 'react';
import {
  Heading1, Heading2, Heading3,
  List, ListOrdered, CheckSquare,
  Quote, Code2, Minus, Bold, Italic,
  GitBranch, Sigma,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Z_INDEX } from '@/lib/constants/z-index';
import type { Editor, Range } from '@tiptap/react';
import { useSlashCommandMenu } from './useSlashCommandMenu';

export interface SlashCommandItem {
  title: string;
  description: string;
  icon: React.ReactNode;
  command: (args: { editor: Editor; range: Range }) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    title: '제목 1',
    description: '큰 섹션 제목',
    icon: <Heading1 className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    title: '제목 2',
    description: '중간 섹션 제목',
    icon: <Heading2 className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    title: '제목 3',
    description: '작은 섹션 제목',
    icon: <Heading3 className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
  },
  {
    title: '굵게',
    description: '굵은 텍스트',
    icon: <Bold className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBold().run(),
  },
  {
    title: '기울임',
    description: '기울임 텍스트',
    icon: <Italic className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleItalic().run(),
  },
  {
    title: '글머리 목록',
    description: '항목 목록',
    icon: <List className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: '번호 목록',
    description: '번호 매기기 목록',
    icon: <ListOrdered className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: '체크리스트',
    description: '할 일 목록',
    icon: <CheckSquare className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    title: '인용',
    description: '인용 블록',
    icon: <Quote className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    title: '코드 블록',
    description: '코드 스니펫',
    icon: <Code2 className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    title: '구분선',
    description: '수평 구분선',
    icon: <Minus className="h-4 w-4" />,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
  {
    title: '다이어그램 (Mermaid)',
    description: 'Mermaid 다이어그램 삽입',
    icon: <GitBranch className="h-4 w-4" />,
    // #949: Insert a mermaid fenced code block template
    command: ({ editor, range }) => {
      const content = 'graph TD\n  A[시작] --> B[처리]\n  B --> C[완료]';
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent(`\`\`\`mermaid\n${content}\n\`\`\``)
        .run();
    },
  },
  {
    title: '수식 (LaTeX)',
    description: 'KaTeX 수식 블록 삽입',
    icon: <Sigma className="h-4 w-4" />,
    // #949: Insert a display-math LaTeX block template
    command: ({ editor, range }) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertContent('$$\nE = mc^2\n$$')
        .run();
    },
  },
];

export interface SlashCommandMenuRef {
  onKeyDown: (args: { event: KeyboardEvent }) => boolean;
}

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
}

export const SlashCommandMenu = forwardRef<SlashCommandMenuRef, SlashCommandMenuProps>(
  function SlashCommandMenu({ items, command }, ref) {
    const { selectedIndex } = useSlashCommandMenu(items, command, ref);

    if (items.length === 0) return null;

    return (
      <div
        role="listbox"
        aria-label="슬래시 명령어"
        aria-activedescendant={`slash-cmd-${selectedIndex}`}
        className="w-64 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-popup)] backdrop-blur-xl shadow-xl py-1"
        style={{ zIndex: Z_INDEX.dropdown }}
      >
        {items.map((item, index) => (
          <button
            key={item.title}
            id={`slash-cmd-${index}`}
            type="button"
            role="option"
            aria-selected={index === selectedIndex}
            onMouseDown={(e) => {
              e.preventDefault();
              command(item);
            }}
            className={cn(
              'flex w-full items-center gap-3 px-3 py-2 text-sm transition-colors',
              'focus-visible:outline-none',
              index === selectedIndex
                ? 'bg-primary-500/10 text-primary-500'
                : 'text-[var(--color-text-primary)] hover:bg-[var(--color-hover)]'
            )}
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--glass-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)]"
            >
              {item.icon}
            </span>
            <div className="text-left">
              <p className="font-medium leading-none">{item.title}</p>
              <p className="mt-0.5 text-xs text-[var(--color-text-tertiary)]">{item.description}</p>
            </div>
          </button>
        ))}
      </div>
    );
  }
);

export default SlashCommandMenu;
