/**
 * useOnlineStatus (#53)
 *
 * Tracks browser online/offline state via navigator.onLine + events.
 * Returns { isOnline, wasOffline } for UI display and sync triggering.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  getPendingTranscripts,
  clearTranscript,
  getPendingCounts,
} from '@/lib/offline/offlineBuffer';
import { meetingApi } from '@/lib/api/ai';
import { loggers } from '@/lib/logger';

const log = loggers.editor;

interface UseOnlineStatusOptions {
  /** Auto-sync pending items when coming back online */
  autoSync?: boolean;
}

interface OnlineStatus {
  isOnline: boolean;
  /** True if user was offline at some point during this session */
  wasOffline: boolean;
  /** Number of items waiting to sync */
  pendingCount: number;
  /** Manually trigger sync */
  syncNow: () => Promise<void>;
  /** Is currently syncing */
  isSyncing: boolean;
}

export function useOnlineStatus(options: UseOnlineStatusOptions = {}): OnlineStatus {
  const { autoSync = true } = options;
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [wasOffline, setWasOffline] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncingRef = useRef(false);
  // #346: Track mount state to avoid state updates on unmounted component
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Update pending count periodically
  useEffect(() => {
    const update = async () => {
      try {
        const counts = await getPendingCounts();
        if (mountedRef.current) {
          setPendingCount(counts.transcripts + counts.operations);
        }
      } catch { /* idb not available */ }
    };

    update();
    const interval = setInterval(update, 5000);
    return () => clearInterval(interval);
  }, []);

  // Sync pending transcripts to server
  const syncNow = useCallback(async () => {
    // #346: syncingRef prevents concurrent queue processing (mutex pattern)
    if (syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    if (mountedRef.current) setIsSyncing(true);

    try {
      const pending = await getPendingTranscripts();
      if (pending.length === 0) return;

      log.info(`[Offline] Syncing ${pending.length} pending transcripts...`);

      for (const item of pending) {
        // Stop processing if component unmounted mid-sync
        if (!mountedRef.current) break;
        try {
          await meetingApi.addTranscript(item.sessionId, {
            text: item.text,
            startMs: item.startMs,
            endMs: item.endMs,
            confidence: item.confidence,
            idempotencyKey: item.id,
          });
          await clearTranscript(item.id);
        } catch (err) {
          log.warn(`[Offline] Failed to sync transcript ${item.id}:`, err);
          // Stop syncing on error — will retry next time
          break;
        }
      }

      const counts = await getPendingCounts();
      if (mountedRef.current) {
        setPendingCount(counts.transcripts + counts.operations);
        log.info(`[Offline] Sync complete. ${counts.transcripts} remaining.`);
      }
    } finally {
      syncingRef.current = false;
      if (mountedRef.current) setIsSyncing(false);
    }
  }, []);

  // Online/offline event listeners
  useEffect(() => {
    let syncDelayTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      setIsOnline(true);
      if (autoSync) {
        // Small delay to let network stabilize
        syncDelayTimer = setTimeout(() => syncNow(), 1000);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
      setWasOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (syncDelayTimer !== null) clearTimeout(syncDelayTimer);
    };
  }, [autoSync, syncNow]);

  return { isOnline, wasOffline, pendingCount, syncNow, isSyncing };
}
