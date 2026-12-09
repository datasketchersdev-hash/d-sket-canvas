import { useTranslation } from 'react-i18next';
import './use-cases.css';

const useCases = ['record', 'organize', 'share'] as const;

export function UseCasesSection() {
  const { t } = useTranslation('landing', { keyPrefix: 'designUseCases' });

  return (
    <section className="lp-use-cases" aria-labelledby="lp-use-cases-title">
      <div className="lp-use-cases__inner">
        <h2 id="lp-use-cases-title">{t('title')}</h2>
        <div className="lp-use-cases__grid">
          {useCases.map((useCase) => {
            const key = `cases.${useCase}`;
            return (
              <article key={useCase} className="lp-use-cases__item">
                <img src={`/landing/use-case-${useCase}.webp`} width={480} height={336} loading="lazy" decoding="async" alt="" />
                <h3>{t(`${key}.title`)}</h3>
                <p>{t(`${key}.description`)}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
