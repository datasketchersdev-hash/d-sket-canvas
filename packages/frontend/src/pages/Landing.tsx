import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet-async';
import { useIsAuthenticated } from '@/store/authStore';
import { LandingHeader } from './landing/LandingHeader';
import { HeroSection } from './landing/HeroSection';
import { HowItWorksSection } from './landing/HowItWorksSection';
import { PricingSection } from './landing/PricingSection';
import { LandingFooter } from './landing/LandingFooter';
import { UseCasesSection } from './landing/UseCasesSection';
import './landing/landing-shell.css';

export default function Landing() {
  const { t, i18n } = useTranslation('landing');
  const isAuthenticated = useIsAuthenticated();

  // #874: 이미 로그인한 사용자는 앱 홈으로 리다이렉트
  if (isAuthenticated) {
    return <Navigate to="/home" replace />;
  }

  return (
    <div className="canvas-landing" id="landing-top" lang={i18n.resolvedLanguage || i18n.language}>
      {/* #871: SEO meta tags */}
      <Helmet>
        <title>{t('seo.title')}</title>
        <meta name="description" content={t('seo.description')} />
        <meta property="og:title" content={t('seo.ogTitle')} />
        <meta property="og:description" content={t('seo.ogDescription')} />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={t('seo.ogTitle')} />
        <meta name="twitter:description" content={t('seo.ogDescription')} />
      </Helmet>
      {/* #92: SEO meta tags + JSON-LD */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'D-SKET Canvas',
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Web',
        description: t('seo.jsonLdDescription'),
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
      })}} />

      <LandingHeader />
      <main id="main-content">
        <HeroSection />
        <HowItWorksSection />
        <UseCasesSection />
        <PricingSection />
      </main>
      <LandingFooter />
    </div>
  );
}
