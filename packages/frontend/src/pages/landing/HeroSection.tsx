import { ArrowDown, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@d-sket/design-system';
import './hero.css';

export function HeroSection() {
  const { t } = useTranslation('landing', { keyPrefix: 'designHero' });

  return (
    <section className="lp-hero" aria-labelledby="landing-title">
      <div className="lp-hero__layout">
        <div className="lp-hero__copy">
          <h1 id="landing-title">
            <span>{t('titleLine1')}</span>{' '}
            <span>{t('titleLine2')}</span>
          </h1>
          <p>{t('description')}</p>
          <div className="lp-hero__actions">
            <Button asChild className="lp-hero__cta">
              <Link to="/canvas/guest">
                {t('cta')} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <a href="#workflow" className="lp-hero__proof">
              {t('seeCanvas')} <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          <p className="lp-hero__access-note">{t('accessNote')}</p>
        </div>

        <img
          className="lp-hero__art"
          src="/landing/conversation-to-canvas.webp"
          width={1200}
          height={800}
          alt=""
          fetchPriority="high"
        />
      </div>
    </section>
  );
}
