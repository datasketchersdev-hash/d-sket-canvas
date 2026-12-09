const CAPABILITY_PATH = /^(\/(?:api\/v\d+\/)?(?:canvas\/share|share|shared|og\/shared|embed|invite|invitations?|beta\/campaigns))\/.+/i;

/** Request targets may contain credentials in both path segments and query parameters. */
export function safeRequestPath(url: string | undefined): string {
  const path = url?.split(/[?#]/, 1)[0] ?? '';
  return path.replace(CAPABILITY_PATH, '$1/[redacted]');
}
