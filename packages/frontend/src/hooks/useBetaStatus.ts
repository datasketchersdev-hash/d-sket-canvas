import { useQuery } from '@tanstack/react-query';
import { betaApi } from '@/lib/api/beta';

export const betaStatusKey = (accountId: string | undefined) => ['beta', 'status', accountId] as const;

export function useBetaStatus(accountId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: betaStatusKey(accountId),
    queryFn: ({ signal }) => betaApi.status(signal),
    enabled: enabled && Boolean(accountId),
    retry: false,
  });
}
