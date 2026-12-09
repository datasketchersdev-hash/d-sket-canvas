import { Trans, useTranslation } from 'react-i18next';
import { getLegalDocumentUrl } from '@/lib/legalDocuments';

export function LegalLinks({ signup = false }: { signup?: boolean }) {
  const { t } = useTranslation('auth');
  const termsUrl = getLegalDocumentUrl('terms');
  const privacyUrl = getLegalDocumentUrl('privacy');

  return (
    <p className="mb-4 text-xs text-[var(--color-text-secondary)]">
      <Trans
        ns="auth"
        i18nKey={signup ? 'register.terms' : 'legal.documentLinks'}
        components={{
          termsLink: (
            <a
              href={termsUrl ?? '/terms'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-500 hover:underline"
            >
              {t('legal.termsTitle')}
            </a>
          ),
          privacyLink: (
            <a
              href={privacyUrl ?? '/privacy'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-500 hover:underline"
            >
              {t('legal.privacyTitle')}
            </a>
          ),
        }}
      />
    </p>
  );
}
