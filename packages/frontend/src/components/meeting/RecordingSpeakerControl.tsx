import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeetingSpeaker } from '@/contexts/MeetingSpeakerContext';

export function RecordingSpeakerControl() {
  const source = useMeetingSpeaker();
  const { t } = useTranslation('meeting');
  const [draft, setDraft] = useState(source?.recordingSpeaker ?? '');
  if (!source?.chooseRecordingSpeaker) return null;
  return (
    <form className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3 py-1.5 text-xs"
      onSubmit={event => { event.preventDefault(); source.chooseRecordingSpeaker?.(draft); }}>
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <span className="shrink-0">{t('currentSpeaker')}</span>
        <input className="min-w-0 flex-1 rounded border border-[var(--color-border)] bg-transparent px-2 py-1"
          maxLength={80} value={draft} onChange={event => setDraft(event.target.value)} placeholder={t('microphoneSource')} />
      </label>
      <button className="shrink-0 rounded px-2 py-1 font-medium disabled:opacity-50" type="submit"
        disabled={draft.trim() === source.recordingSpeaker}>{t('applySpeaker')}</button>
    </form>
  );
}
