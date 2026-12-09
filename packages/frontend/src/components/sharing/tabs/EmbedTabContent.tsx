/**
 * EmbedTabContent — ShareDialog Embed 탭 (#912)
 * ShareDialog에서 추출 (#1038)
 */

import { memo, useState, useCallback, useEffect } from 'react';
import { Code2, Copy, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Spinner } from '@/components/common/Loaders';
import type { ShareLink } from '@/types/permission';

interface EmbedTabContentProps {
  shareLinks: ShareLink[];
  shareLinksLoading: boolean;
}

export const EmbedTabContent = memo(function EmbedTabContent({
  shareLinks,
  shareLinksLoading,
}: EmbedTabContentProps) {
  const { t: tCanvas } = useTranslation('canvas');
  const [selectedToken, setSelectedToken] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // 활성화된 공유 링크만 필터
  const activeLinks = shareLinks.filter((l) => l.isActive);

  // 첫 번째 활성 링크를 기본 선택
  useEffect(() => {
    if (activeLinks.length > 0 && !selectedToken) {
      setSelectedToken(activeLinks[0]!.token);
    }
  }, [activeLinks, selectedToken]);

  const embedUrl = selectedToken
    ? `${window.location.origin}/embed/${selectedToken}`
    : '';

  const iframeCode = embedUrl
    ? `<iframe\n  src="${embedUrl}"\n  width="100%"\n  height="480"\n  style="border:none;border-radius:12px;"\n  allow="fullscreen"\n  title="D-Sket Canvas"\n></iframe>`
    : '';

  const handleCopy = useCallback(() => {
    if (!iframeCode) return;
    navigator.clipboard.writeText(iframeCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }, [iframeCode]);

  if (shareLinksLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="lg" />
      </div>
    );
  }

  if (activeLinks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-surface-2)]">
          <Code2 className="h-6 w-6 text-[var(--color-text-tertiary)]" />
        </div>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">
          {tCanvas('share.embed.noLinks')}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)]">
          {tCanvas('share.embed.noLinksDesc')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 링크 선택 */}
      {activeLinks.length > 1 && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--color-text-secondary)]">
            {tCanvas('share.embed.selectLink')}
          </label>
          <select
            value={selectedToken}
            onChange={(e) => setSelectedToken(e.target.value)}
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg)] px-3 py-2 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-border-strong)]"
          >
            {activeLinks.map((link) => (
              <option key={link.id} value={link.token}>
                {link.role} — {link.token.slice(0, 8)}…
              </option>
            ))}
          </select>
        </div>
      )}

      {/* 임베드 URL */}
      <div>
        <p className="mb-1.5 text-xs font-medium text-[var(--color-text-secondary)]">
          {tCanvas('share.embed.embedUrl')}
        </p>
        <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-input-bg)] px-3 py-2">
          <span className="flex-1 truncate text-xs text-[var(--color-text-primary)] font-mono">
            {embedUrl}
          </span>
        </div>
      </div>

      {/* iframe 코드 스니펫 */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-xs font-medium text-[var(--color-text-secondary)]">
            {tCanvas('share.embed.iframeCode')}
          </p>
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-hover)] transition-colors"
          >
            {copied ? (
              <><Check className="h-3 w-3 text-success-500" />{tCanvas('share.embed.copied')}</>
            ) : (
              <><Copy className="h-3 w-3" />{tCanvas('share.embed.copy')}</>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-xs text-[var(--color-text-primary)] font-mono leading-relaxed whitespace-pre">
          {iframeCode}
        </pre>
      </div>

      {/* 안내 */}
      <p className="text-xs text-[var(--color-text-tertiary)]">
        {tCanvas('share.embed.hint')}
      </p>
    </div>
  );
});
