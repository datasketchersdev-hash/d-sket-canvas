import { useTranslation } from 'react-i18next';
import { Button } from '@d-sket/design-system';
import { useSaveRecoveryStore, resolveSaveRecovery } from '@/lib/canvasPersistence';

export function SaveRecoveryDialog() {
  const { t } = useTranslation('canvas');
  const { conflict, lastRecovery, blocked } = useSaveRecoveryStore();
  function download() {
    const record = conflict ?? lastRecovery;
    if (!record) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'canvas-recovery-versions.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!conflict) return lastRecovery ? (
    <button data-testid="save-recovery-download" onClick={download} className="fixed bottom-2 left-2 z-50 rounded border bg-white px-3 py-2 text-sm">
      {t('saveRecovery.download')}
    </button>
  ) : null;
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="save-recovery-title"
        data-testid="save-conflict-dialog" className="w-full max-w-3xl rounded-xl bg-white p-5 text-slate-900 shadow-xl">
        <h2 id="save-recovery-title" className="text-lg font-semibold">{t(blocked ? 'saveRecovery.revoked' : 'saveRecovery.title')}</h2>
        <p className="my-3">{t(conflict.stored ? 'saveRecovery.preserved' : 'saveRecovery.memoryOnly')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><h3>{t('saveRecovery.mine')}</h3><pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-slate-100 p-2 text-xs">{JSON.stringify(conflict.local, null, 2)}</pre></div>
          <div><h3>{t('saveRecovery.server')}</h3><pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-slate-100 p-2 text-xs">{JSON.stringify(conflict.remote, null, 2)}</pre></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button data-testid="save-conflict-download" onClick={download} className="rounded border px-3 py-2">{t('saveRecovery.download')}</button>
          <button data-testid="save-conflict-server" disabled={blocked} onClick={() => void resolveSaveRecovery('remote').catch(() => {})} className="rounded border px-3 py-2">{t('saveRecovery.useServer')}</button>
          <Button
            type="button"
            data-testid="save-conflict-reapply"
            disabled={blocked}
            onClick={() => void resolveSaveRecovery('local').catch(() => {})}
            className="h-auto px-3 py-2"
          >
            {t('saveRecovery.reapply')}
          </Button>
        </div>
      </section>
    </div>
  );
}
