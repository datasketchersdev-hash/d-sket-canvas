import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { claimGuestCanvas } from '@/lib/api/canvas';
import { queryKeys } from '@/lib/queryKeys';
import { clearGuestCanvas, hasGuestCanvas, loadGuestCanvas } from '@/lib/guestCanvasStore';
import type { GuestCanvasDocument } from '@/lib/guestCanvas';
import { toast } from '@/hooks/mvvm/useToastVM';
import { clearGuestMeetingIntent, hasGuestMeetingIntent } from '@/hooks/useAuthEntry';

const DISMISS_KEY = 'd-sket-guest-claim-dismissed-v1'; // gitleaks:allow public localStorage preference name

interface UseClaimCanvasModalVMOptions {
  enabled: boolean;
}

function getDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === 'true';
  } catch {
    return false;
  }
}

function setDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, 'true');
  } catch {
    // storage unavailable; modal can safely appear again next session
  }
}

export function useClaimCanvasModalVM({ enabled }: UseClaimCanvasModalVMOptions) {
  const { t } = useTranslation('editor');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [guestCanvas, setGuestCanvas] = useState<GuestCanvasDocument | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);

  useEffect(() => {
    let mounted = true;

    // Prioritize authentication and explicit invitation or canvas destinations.
    if (!enabled || (pathname !== '/' && pathname !== '/canvas/guest')) {
      setOpen(false);
      return;
    }
    if (getDismissed() && !hasGuestMeetingIntent()) return;

    void hasGuestCanvas().then(async (exists) => {
      if (!exists || !mounted) return;
      const canvas = await loadGuestCanvas();
      if (!mounted) return;
      setGuestCanvas(canvas);
      setOpen(true);
    });

    return () => {
      mounted = false;
    };
  }, [enabled, pathname]);

  const handleClaim = async () => {
    if (!guestCanvas) return;

    setIsClaiming(true);
    try {
      const claimed = await claimGuestCanvas({
        name: guestCanvas.name,
        nodes: guestCanvas.nodes,
        edges: guestCanvas.edges,
        viewport: guestCanvas.viewport,
        settings: guestCanvas.settings,
      });
      await clearGuestCanvas();
      try {
        localStorage.removeItem(DISMISS_KEY);
      } catch {
        // storage unavailable
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.canvases.all() });
      const openMeeting = hasGuestMeetingIntent();
      clearGuestMeetingIntent();
      setOpen(false);
      toast.success(t('guest.claimSuccess'));
      navigate(`/canvas/${claimed.id}`, {
        replace: true,
        ...(openMeeting ? { state: { openBetaMeeting: true } } : {}),
      });
    } catch (err) {
      toast.error(t('guest.claimError'), err instanceof Error ? err.message : undefined);
    } finally {
      setIsClaiming(false);
    }
  };

  const handleDiscard = async () => {
    await clearGuestCanvas();
    clearGuestMeetingIntent();
    setDismissed();
    setOpen(false);
  };

  const handleLater = () => {
    clearGuestMeetingIntent();
    setOpen(false);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) setOpen(true);
    else handleLater();
  };

  return {
    open,
    setOpen: handleOpenChange,
    guestCanvas,
    isClaiming,
    handleClaim,
    handleDiscard,
    handleLater,
  };
}
