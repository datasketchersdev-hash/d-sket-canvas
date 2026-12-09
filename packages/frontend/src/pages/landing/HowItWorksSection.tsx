import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import './workflow.css';

const editorImage = '/landing/meeting-editor.webp';

export function HowItWorksSection() {
  const { t } = useTranslation('landing', { keyPrefix: 'designWorkflow' });
  const dialog = useRef<HTMLDialogElement>(null);
  const [originalSize, setOriginalSize] = useState(true);

  function viewEditor() {
    setOriginalSize(true);
    dialog.current?.showModal();
  }

  return (
    <section id="workflow" className="workflow-section" aria-labelledby="workflow-heading">
      <div className="workflow-inner">
        <header className="workflow-intro">
          <h2 id="workflow-heading">{t('title')}</h2>
          <p>{t('intro')}</p>
        </header>

        <figure className="workflow-product">
          <button type="button" className="workflow-shot" onClick={viewEditor}
            aria-label={t('expand')} aria-haspopup="dialog">
            <img src={editorImage} alt={t('alt')} loading="lazy" decoding="async" />
            <span className="workflow-expand"><Maximize2 size={16} aria-hidden="true" />{t('expand')}</span>
          </button>
          <figcaption>{t('caption')}</figcaption>
        </figure>

        <ol className="workflow-steps">
          {(['record', 'organize', 'share'] as const).map(step => (
            <li key={step}>
              <h3>{t(`steps.${step}.title`)}</h3>
              <p>{t(`steps.${step}.text`)}</p>
            </li>
          ))}
        </ol>
      </div>

      <dialog ref={dialog} className="workflow-lightbox" aria-labelledby="workflow-viewer-title"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="workflow-viewer">
          <div className="workflow-viewer-bar">
            <h3 id="workflow-viewer-title">{t('caption')}</h3>
            <div className="workflow-viewer-controls">
              <button type="button" onClick={() => setOriginalSize(value => !value)}>
                {originalSize ? <ZoomOut size={17} aria-hidden="true" /> : <ZoomIn size={17} aria-hidden="true" />}
                {t(originalSize ? 'fit' : 'actual')}
              </button>
              <button className="workflow-close" type="button" onClick={() => dialog.current?.close()}
                aria-label={t('close')} title={t('close')}><X size={20} aria-hidden="true" /></button>
            </div>
          </div>
          <div className="workflow-viewer-image" tabIndex={0} role="region" aria-label={t('alt')}>
            <img src={editorImage} alt={t('alt')} className={originalSize ? 'workflow-original' : undefined}
              loading="lazy" decoding="async" />
          </div>
        </div>
      </dialog>
    </section>
  );
}
