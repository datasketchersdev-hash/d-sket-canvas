import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { termsDocument, privacyDocument } from 'virtual:canvas-legal-documents';
import { getLegalDocumentUrl, type LegalDocumentKind } from '@/lib/legalDocuments';

const documentComponents: Components = {
  table: ({ node: _node, ...props }) => (
    <div className="my-4 max-w-full overflow-x-auto">
      <table className="min-w-[28rem] text-sm" {...props} />
    </div>
  ),
};

function legalLink(url: string): string {
  if (url === './canvas-beta-terms.ko.md' || url === '/terms') return getLegalDocumentUrl('terms') ?? '/terms';
  if (url === './canvas-beta-privacy.ko.md' || url === '/privacy') return getLegalDocumentUrl('privacy') ?? '/privacy';
  return defaultUrlTransform(url);
}

export default function LegalDocument({ kind }: { kind: LegalDocumentKind }) {
  const { t, i18n } = useTranslation('auth');
  const url = getLegalDocumentUrl(kind);
  const title = t(kind === 'terms' ? 'legal.termsTitle' : 'legal.privacyTitle');
  const document = kind === 'terms' ? termsDocument : privacyDocument;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-8 sm:py-16">
      <header className="space-y-3 border-b border-[var(--color-border)] pb-5">
        <Link to="/auth/register" className="text-sm text-primary-500 hover:underline">
          {t('legal.backToSignup')}
        </Link>
        <h1 className="break-words text-2xl font-semibold text-[var(--color-text-primary)] sm:text-3xl">
          {title}
        </h1>
        {!url && !i18n.resolvedLanguage?.startsWith('ko') && (
          <p className="text-sm text-[var(--color-text-secondary)]">{t('legal.documentLanguage')}</p>
        )}
      </header>
      {url ? (
        <a href={url} className="self-start text-primary-500 hover:underline">
          {t('legal.openDocument')}
        </a>
      ) : (
        <article lang="ko" className="markdown-content min-w-0 break-words text-base leading-relaxed text-[var(--color-text-primary)] [&_h2]:mb-3 [&_h2]:mt-8 [&_li]:mb-2 [&_th]:align-top [&_td]:align-top">
          <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={legalLink} components={documentComponents}>
            {document}
          </ReactMarkdown>
        </article>
      )}
    </main>
  );
}
