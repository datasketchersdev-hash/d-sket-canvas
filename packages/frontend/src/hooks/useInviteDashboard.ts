import { useCallback, useEffect, useState } from 'react';
import { permissionApi } from '@/lib/api/permission';
import type { Invitation } from '@/types/permission';

export interface UseInviteDashboardReturn {
  invitations: Invitation[];
  loading: boolean;
  unavailable: boolean;
  fetchInvitations: () => Promise<void>;
}

export function useInviteDashboard(): UseInviteDashboardReturn {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  const fetchInvitations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await permissionApi.getSentInvitations();
      setInvitations(data.invitations);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvitations();
  }, [fetchInvitations]);

  return {
    invitations,
    loading,
    unavailable,
    fetchInvitations,
  };
}
