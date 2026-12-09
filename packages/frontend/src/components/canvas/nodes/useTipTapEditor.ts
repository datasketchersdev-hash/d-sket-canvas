import { useCallback, useEffect, useRef, useState } from 'react';
import {
  useEditor,
  ReactRenderer,
  Extension,
  type Editor,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Suggestion, { type SuggestionProps, type SuggestionKeyDownProps } from '@tiptap/suggestion';
import { Markdown } from 'tiptap-markdown';
import tippy, { type Instance as TippyInstance, type Props as TippyProps } from 'tippy.js';
import {
  SlashCommandMenu,
  SLASH_COMMANDS,
  type SlashCommandMenuRef,
  type SlashCommandItem,
} from './SlashCommandMenu';

// ── Slash Commands Extension ─────────────────────────────────────────────────

const SlashCommandsExtension = Extension.create({
  name: 'slashCommands',
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashCommandItem>({
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        items: ({ query }: { query: string }) =>
          SLASH_COMMANDS.filter(
            (item) =>
              item.title.toLowerCase().includes(query.toLowerCase()) ||
              item.description.toLowerCase().includes(query.toLowerCase())
          ),
        command: ({
          editor,
          range,
          props,
        }: {
          editor: SuggestionProps<SlashCommandItem>['editor'];
          range: SuggestionProps<SlashCommandItem>['range'];
          props: SlashCommandItem;
        }) => {
          props.command({ editor, range });
        },
        render: () => {
          let component: ReactRenderer<SlashCommandMenuRef, { items: SlashCommandItem[]; command: (item: SlashCommandItem) => void }>;
          let popup: TippyInstance[];

          return {
            onStart: (props: SuggestionProps<SlashCommandItem>) => {
              component = new ReactRenderer(SlashCommandMenu, {
                props: {
                  items: props.items,
                  command: (item: SlashCommandItem) => props.command(item),
                },
                editor: props.editor,
              });

              if (!props.clientRect) return;

              popup = tippy('body', {
                getReferenceClientRect: props.clientRect as () => DOMRect,
                appendTo: () => document.body,
                content: component.element,
                showOnCreate: true,
                interactive: true,
                trigger: 'manual',
                placement: 'bottom-start',
                animation: 'shift-away',
                theme: 'none',
                offset: [0, 8],
              } as Partial<TippyProps>);
            },

            onUpdate(props: SuggestionProps<SlashCommandItem>) {
              component.updateProps({
                items: props.items,
                command: (item: SlashCommandItem) => props.command(item),
              });

              if (!props.clientRect) return;

              popup[0]?.setProps({
                getReferenceClientRect: props.clientRect as () => DOMRect,
              });
            },

            onKeyDown(props: SuggestionKeyDownProps) {
              if (props.event.key === 'Escape') {
                popup[0]?.hide();
                return true;
              }
              return component.ref?.onKeyDown({ event: props.event as unknown as Parameters<SlashCommandMenuRef['onKeyDown']>[0]['event'] }) ?? false;
            },

            onExit() {
              popup[0]?.destroy();
              component.destroy();
            },
          };
        },
      }),
    ];
  },
});

// ── tiptap-markdown storage helper ──────────────────────────────────────────
// tiptap-markdown은 editor.storage에 동적으로 등록되어 공식 타입에 없음.
// 단일 헬퍼로 unknown 캐스트를 가두어 호출부의 타입 안전성을 회복한다.
interface MarkdownStorage {
  markdown: { getMarkdown: () => string };
}

function getMarkdownFromEditor(editor: Editor): string {
  return (editor.storage as unknown as MarkdownStorage).markdown.getMarkdown();
}

// ── Hook ────────────────────────────────────────────────────────────────────

export function useTipTapEditor({
  content,
  onChange,
  onBlur,
  onKeyDown,
  placeholder = '내용을 입력하거나 / 를 눌러 명령어를 사용하세요',
}: {
  content: string;
  onChange: (markdown: string) => void;
  onBlur: () => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  placeholder?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  // #1002: 링크 삽입 다이얼로그 상태 (window.prompt 대체)
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkInputValue, setLinkInputValue] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: { HTMLAttributes: { class: 'hljs' } },
      }),
      Placeholder.configure({ placeholder }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'text-primary-500 underline hover:text-primary-600 nodrag' },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown.configure({
        html: false,
        transformCopiedText: true,
        transformPastedText: true,
      }),
      SlashCommandsExtension,
    ],
    content: content || '',
    onUpdate: ({ editor: e }) => {
      onChange(getMarkdownFromEditor(e));
    },
    onBlur: () => onBlur(),
    editorProps: {
      handleKeyDown: (_view: unknown, event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          onKeyDown?.(event as unknown as KeyboardEvent);
          return false;
        }
        event.stopPropagation();
        return false;
      },
    },
  });

  // content prop 변경 시 editor 내용 동기화
  useEffect(() => {
    if (!editor) return;
    const current = getMarkdownFromEditor(editor);
    if (content !== current) {
      editor.commands.setContent(content);
    }
  }, [content, editor]);

  // #1002: window.prompt → Dialog 기반 링크 삽입
  const setLink = useCallback(() => {
    if (!editor) return;
    const previousUrl = (editor.getAttributes('link').href as string | undefined) ?? '';
    setLinkInputValue(previousUrl);
    setLinkDialogOpen(true);
  }, [editor]);

  const applyLink = useCallback(() => {
    if (!editor) return;
    const url = linkInputValue.trim();
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }
    setLinkDialogOpen(false);
  }, [editor, linkInputValue]);

  return {
    editorRef,
    editor,
    linkDialogOpen,
    setLinkDialogOpen,
    linkInputValue,
    setLinkInputValue,
    setLink,
    applyLink,
  };
}
