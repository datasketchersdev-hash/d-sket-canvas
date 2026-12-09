/**
 * TranscriptTab (#828)
 *
 * Extracted from MeetingEndDialog.tsx.
 * Shows transcript list with copy-to-clipboard button.
 */

import * as React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { TranscriptView } from './TranscriptView';
import type { useMeetingTranscripts } from '@/hooks/mvvm/useMeetingStateVM';

interface TranscriptTabProps {
  transcripts: ReturnType<typeof useMeetingTranscripts>;
}

export function TranscriptTab({ transcripts }: TranscriptTabProps) {
  const { t } = useTranslation('meeting');
  const [copied, setCopied] = React.useState(false);
  const copyTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => () => {
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
  }, []);

  const handleCopyTranscript = React.useCallback(async () => {
    const text = transcripts
      .map((tr) => {
        const totalSec = Math.floor(tr.startMs / 1000);
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        const timestamp = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const speaker = tr.speakerName ? `[${tr.speakerName}] ` : '';
        return `${timestamp} ${speaker}${tr.text}`;
      })
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard API not available — silently ignore
    }
  }, [transcripts]);

  return (
    <Tabs.Content value="transcript" className="p-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t('endDialog.utterances', { count: transcripts.length })}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyTranscript}
            className="gap-2"
            disabled={transcripts.length === 0}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-green-500" />
                {t('endDialog.copied')}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                {t('endDialog.copyTranscript')}
              </>
            )}
          </Button>
        </div>

        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3">
          <TranscriptView
            transcripts={transcripts}
            hideInterim
            className="max-h-[360px]"
          />
        </div>
      </div>
    </Tabs.Content>
  );
}
