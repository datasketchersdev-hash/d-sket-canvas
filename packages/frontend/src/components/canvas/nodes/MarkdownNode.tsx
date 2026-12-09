import { SnapNodeResizer } from '../SnapNodeResizer';
import { memo, useEffect, useMemo, useRef, useState, lazy, Suspense, isValidElement } from 'react';
import { type NodeProps } from '@xyflow/react';
import ReactMarkdown from 'react-markdown';

// #1074: Lazy-load TipTapEditor (~80KB gzipped: tiptap + tippy.js + extensions)
// Only loaded when user enters edit mode (double-click)
const TipTapEditor = lazy(() => import('./TipTapEditor'));
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize from 'rehype-sanitize';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import sql from 'highlight.js/lib/languages/sql';
import rust from 'highlight.js/lib/languages/rust';
import go from 'highlight.js/lib/languages/go';

import { useTranslation } from 'react-i18next';

import type { CanvasNode } from '@/types';
import { cn } from '@/lib/utils';
import { useMarkdownNode, isSafeHref } from '@/hooks/mvvm/useMarkdownNode';
import { NodeEditingBadge } from '@/components/collaboration/NodeEditingBadge';
import { BaseNodeHandles } from './BaseNodeHandles';

/**
 * Markdown document node component for canvas
 *
 * Features:
 *   - View / edit dual mode (double-click to edit)
 *   - Code block syntax highlighting via highlight.js (limited language set)
 *   - Interactive GFM task-list checkboxes
 *   - Scrollable overflow table wrapper
 *   - External links open in new tab
 *
 * #1210: 비즈니스 로직은 useMarkdownNode ViewModel 훅으로 추출.
 * 본 컴포넌트는 vm 결과 + 마크다운 렌더링 책임만.
 */

/** highlight.js languages bundled (common set, ~80 KB minified) */
const HL_LANGUAGES = {
  javascript,
  typescript,
  python,
  bash,
  json,
  css,
  xml,
  yaml,
  sql,
  rust,
  go,
} as const;

/** rehype-highlight plugin, configured once at module level */
// Cast to satisfy react-markdown's Pluggable (mutable tuple) type
const REHYPE_HIGHLIGHT = [
  rehypeHighlight,
  { languages: HL_LANGUAGES, ignoreMissing: true },
// eslint-disable-next-line @typescript-eslint/no-explicit-any
] as [typeof rehypeHighlight, Record<string, any>];

// ── Mermaid lazy-loader ──────────────────────────────────────────────────────
// Mermaid is ~2.5 MB, so we load it only when a mermaid block is rendered.

// eslint-disable-next-line @typescript-eslint/consistent-type-imports
type MermaidType = typeof import('mermaid').default;
let mermaidInstance: Promise<MermaidType> | null = null;

function getMermaid(): Promise<MermaidType> {
  if (!mermaidInstance) {
    mermaidInstance = import('mermaid').then(({ default: m }) => {
      m.initialize({ startOnLoad: false, securityLevel: 'strict' });
      return m;
    });
  }
  return mermaidInstance;
}

let mermaidSeq = 0;

/**
 * #949: Renders a Mermaid diagram from a fenced code block (```mermaid).
 * Lazy-loads the mermaid library on first use and re-renders whenever the
 * diagram code or dark-mode preference changes.
 */
const MermaidBlock = memo(function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const idRef = useRef(`md-mermaid-${++mermaidSeq}`);

  useEffect(() => {
    let cancelled = false;
    setSvg('');
    setError('');

    const isDark = document.documentElement.classList.contains('dark');

    getMermaid().then((m) => {
      m.initialize({
        startOnLoad: false,
        theme: isDark ? 'dark' : 'neutral',
        securityLevel: 'strict',
      });
      return m.render(idRef.current, code);
    })
      .then(({ svg: rendered }) => {
        if (!cancelled) setSvg(rendered);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '다이어그램 렌더링 오류');
        }
      });

    return () => { cancelled = true; };
  }, [code]);

  if (error) {
    return (
      <div className="my-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-800 dark:bg-red-950 dark:text-red-400">
        <span className="font-semibold">Mermaid 오류: </span>{error}
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-2 flex items-center justify-center rounded-md bg-gray-50 py-4 text-xs text-gray-400 dark:bg-gray-800">
        다이어그램 렌더링 중…
      </div>
    );
  }

  return (
    <div
      className="mermaid-diagram my-2 overflow-x-auto rounded-md bg-white p-2 nodrag nowheel dark:bg-gray-900"
       
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
});

// ── KaTeX renderer ───────────────────────────────────────────────────────────

/**
 * #949: Renders a LaTeX math expression using KaTeX.
 * Used for both inline ($...$) and display ($$...$$) math.
 * Falls back to plain code on parse errors (throwOnError: false keeps KaTeX
 * from crashing on unsupported macros).
 */
const KatexRenderer = memo(function KatexRenderer({
  content,
  display,
}: {
  content: string;
  display: boolean;
}) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(content, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        output: 'html',
      });
    } catch {
      return null;
    }
  }, [content, display]);

  if (!html) {
    return <code className="text-red-400">{content}</code>;
  }

  if (display) {
    return (
      <div
        className="katex-display-wrapper my-2 overflow-x-auto py-1 text-center"
         
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <span
       
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

// ── Component ────────────────────────────────────────────────────────────────

function MarkdownNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const { t } = useTranslation('canvas');
  const vm = useMarkdownNode({ id, data });

  /**
   * Custom react-markdown components.
   * Re-created only when `toggleCheckbox` changes (i.e. when `content` changes).
   */
  const mdComponents = useMemo(
    () => ({
      /** Interactive task-list checkbox */
      input(props: React.InputHTMLAttributes<HTMLInputElement>) {
        if (props.type !== 'checkbox') {
          return <input {...props} />;
        }
        // checkboxIndexRef is reset to 0 just before <ReactMarkdown> renders
        const idx = vm.checkboxIndexRef.current++;
        return (
          <input
            type="checkbox"
            checked={!!props.checked}
            onChange={() => vm.toggleCheckbox(idx)}
            className="nodrag mr-1.5 cursor-pointer accent-primary-500 align-middle"
            aria-label={`Task ${idx + 1}`}
          />
        );
      },

      /** External links — open in new tab, prevent canvas drag */
      a({
        href,
        children,
        ...props
      }: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
        if (!isSafeHref(href)) {
          return <span {...props}>{children}</span>;
        }
        const isExternal = href!.startsWith('http://') || href!.startsWith('https://');
        return (
          <a
            href={href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            onClick={(e) => e.stopPropagation()}
            className="nodrag text-primary-500 underline hover:text-primary-600"
            {...props}
          >
            {children}
          </a>
        );
      },

      /** Table with horizontal-scroll wrapper */
      table({ children, ...props }: React.HTMLAttributes<HTMLTableElement>) {
        return (
          <div className="my-2 overflow-x-auto rounded border border-[var(--color-border)]">
            <table className="w-full border-collapse text-sm" {...props}>
              {children}
            </table>
          </div>
        );
      },

      /**
       * Pre block — intercepts mermaid and display-math code blocks.
       * All other fenced code blocks fall through to regular pre rendering.
       */
      pre({ children, ...props }: React.HTMLAttributes<HTMLPreElement>) {
        // Peek at the single <code> child to detect mermaid / math-display blocks.
        const arr = Array.isArray(children) ? children : [children];
        const codeChild = arr.find(
          (c): c is React.ReactElement<{ className?: string; children?: React.ReactNode }> =>
            isValidElement(c) && c.type === 'code',
        );

        if (codeChild) {
          const cls = codeChild.props.className ?? '';
          const rawCode = String(codeChild.props.children ?? '').trimEnd();

          // #949: Mermaid fenced code block
          if (cls.includes('language-mermaid')) {
            return <MermaidBlock code={rawCode} />;
          }

          // #949: LaTeX display math ($$...$$)
          if (cls.includes('math-display')) {
            return <KatexRenderer content={rawCode.trim()} display={true} />;
          }
        }

        return (
          <pre
            className="nowheel nodrag my-2 overflow-x-auto rounded-md p-0 text-xs"
            {...props}
          >
            {children}
          </pre>
        );
      },

      /**
       * Inline code — intercepts remark-math inline math ($...$).
       * All other inline code passes through unchanged.
       */
      code({ className, children, ...props }: React.HTMLAttributes<HTMLElement>) {
        // #949: LaTeX inline math ($...$) produced by remark-math
        if (className?.includes('math-inline')) {
          return <KatexRenderer content={String(children).trim()} display={false} />;
        }
        return (
          <code className={className} {...props}>
            {children}
          </code>
        );
      },
    }),
    // mdComponents는 vm.toggleCheckbox / checkboxIndexRef만 사용.
    // 전체 vm을 dep으로 두면 캔버스 hover/selected 같은 비관련 변화에도 매번 새로 생성됨.
    [vm.toggleCheckbox, vm.checkboxIndexRef],
  );

  return (
    <>
      <SnapNodeResizer
        minWidth={200}
        minHeight={120}
        isVisible={selected}
        lineClassName="!border-primary-500"
        handleClassName="!h-3 !w-3 !rounded !border-2 !border-primary-500 !bg-[var(--color-surface)]"
      />

      {/* Phase 3-A: 팀원 편집 잠금 배지 */}
      <NodeEditingBadge nodeId={id} />

      <div
        className={cn(
          'group flex flex-col h-full w-full min-h-[120px] min-w-[200px] rounded-2xl border shadow-sm transition-all duration-200',
          'border-[var(--color-border)] bg-[var(--color-surface)]',
          selected
            ? 'ring-2 ring-primary-500 ring-offset-2 ring-offset-[var(--color-background)]'
            : 'hover:shadow-md',
          data.locked && 'cursor-not-allowed opacity-70'
        )}
        role="article"
        aria-label={`Markdown node: ${vm.content ? vm.content.slice(0, 50) : 'empty'}`}
        onDoubleClick={vm.handleDoubleClick}
        onTouchEnd={vm.handleDoubleTap}
      >
        {/* Handles */}
        <BaseNodeHandles />

        {/* Header label */}
        <div className="flex items-center gap-1.5 border-b border-[var(--color-border)] bg-[var(--color-background-secondary)] px-3 py-1.5 text-xs text-[var(--color-text-tertiary)] select-none shrink-0 rounded-t-2xl">
          <span>📄</span>
          <span>{t('nodes.markdownLabel')}</span>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden p-3">
          {vm.isEditing ? (
            <Suspense fallback={<div className="h-full animate-pulse bg-[var(--color-background-secondary)] rounded" />}>
            <TipTapEditor
              content={vm.content}
              onChange={vm.handleEditorChange}
              onBlur={vm.handleBlur}
              onKeyDown={vm.handleEditorKeyDown}
              placeholder={t('nodes.enterMarkdown')}
              className="h-full"
            />
            </Suspense>
          ) : (
            <div className="nodrag nowheel h-full w-full overflow-y-auto">
              {vm.content ? (
                <div
                  className="markdown-content prose prose-sm dark:prose-invert max-w-none text-sm text-[var(--color-text-primary)]"
                  data-testid="markdown-rendered"
                >
                  {/* Reset checkbox index before each render pass */}
                  {((vm.checkboxIndexRef.current = 0), null)}
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeSanitize, REHYPE_HIGHLIGHT]}
                    components={mdComponents}
                  >
                    {vm.content}
                  </ReactMarkdown>
                </div>
              ) : (
                <span className="text-[var(--color-text-tertiary)] text-sm">
                  {t('nodes.doubleClickToEditMarkdown')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Lock indicator */}
        {data.locked && data.lockedBy && (
          <div className="absolute -top-6 left-0 rounded bg-warning-500 px-2 py-0.5 text-xs text-white">
            {t('nodes.lockedBy', { userName: data.lockedBy.userName })}
          </div>
        )}
      </div>
    </>
  );
}

export default memo(MarkdownNode);
