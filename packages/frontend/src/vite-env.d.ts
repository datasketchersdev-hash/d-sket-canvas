/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_WS_URL: string;
  readonly VITE_APP_NAME: string;
  readonly VITE_CANVAS_TERMS_URL?: string;
  readonly VITE_CANVAS_PRIVACY_URL?: string;
  readonly VITE_CANVAS_GOOGLE_OAUTH_ENABLED?: string;
  readonly VITE_GA_MEASUREMENT_ID?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_SENTRY_ENABLE_LOCAL?: string;
  readonly VITE_SENTRY_TEST_PROBE_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** #1277: DevDrawer production gate — injected by Vite define */
declare const __DEV_DRAWER__: boolean;

declare module 'virtual:canvas-legal-documents' {
  export const termsDocument: string;
  export const privacyDocument: string;
}
