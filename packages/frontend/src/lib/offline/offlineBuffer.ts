/**
 * Offline Buffer (#53)
 *
 * IndexedDB-backed buffer for storing transcript data and canvas operations
 * while offline. Syncs to server when connection is restored.
 */

import { openDB, type IDBPDatabase } from 'idb';
import { logger } from '@/lib/logger';

const DB_NAME = 'dsket-offline';
const DB_VERSION = 1;
const STORE_TRANSCRIPTS = 'pending-transcripts';
const STORE_OPERATIONS = 'pending-operations';

interface PendingTranscript {
  id: string; // idempotency key
  sessionId: string;
  text: string;
  startMs: number;
  endMs: number;
  confidence: number;
  createdAt: number;
}

interface PendingOperation {
  id: string;
  canvasId: string;
  operation: Record<string, unknown>;
  createdAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_TRANSCRIPTS)) {
          db.createObjectStore(STORE_TRANSCRIPTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_OPERATIONS)) {
          db.createObjectStore(STORE_OPERATIONS, { keyPath: 'id' });
        }
      },
    }).catch((err) => {
      // Reset cache so next call retries instead of returning the rejected Promise forever
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

const MAX_QUEUE_SIZE = 1000;

// ── Transcript buffer ──────────────────────────────────────────────────────

export async function bufferTranscript(transcript: PendingTranscript): Promise<void> {
  const db = await getDB();
  const count = await db.count(STORE_TRANSCRIPTS);
  if (count >= MAX_QUEUE_SIZE) {
    // Evict oldest entries to make room
    const all = await db.getAllKeys(STORE_TRANSCRIPTS);
    const toDelete = all.slice(0, count - MAX_QUEUE_SIZE + 1);
    const tx = db.transaction(STORE_TRANSCRIPTS, 'readwrite');
    for (const key of toDelete) tx.store.delete(key);
    await tx.done;
    logger.warn(`[OfflineBuffer] Transcript queue overflow: evicted ${toDelete.length} oldest entries`);
  }
  await db.put(STORE_TRANSCRIPTS, transcript);
}

export async function getPendingTranscripts(): Promise<PendingTranscript[]> {
  const db = await getDB();
  return db.getAll(STORE_TRANSCRIPTS);
}

export async function clearTranscript(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_TRANSCRIPTS, id);
}

export async function clearAllTranscripts(): Promise<void> {
  const db = await getDB();
  await db.clear(STORE_TRANSCRIPTS);
}

// ── Operation buffer ───────────────────────────────────────────────────────

export async function bufferOperation(op: PendingOperation): Promise<void> {
  const db = await getDB();
  const count = await db.count(STORE_OPERATIONS);
  if (count >= MAX_QUEUE_SIZE) {
    const all = await db.getAllKeys(STORE_OPERATIONS);
    const toDelete = all.slice(0, count - MAX_QUEUE_SIZE + 1);
    const tx = db.transaction(STORE_OPERATIONS, 'readwrite');
    for (const key of toDelete) tx.store.delete(key);
    await tx.done;
    logger.warn(`[OfflineBuffer] Operation queue overflow: evicted ${toDelete.length} oldest entries`);
  }
  await db.put(STORE_OPERATIONS, op);
}

export async function getPendingOperations(): Promise<PendingOperation[]> {
  const db = await getDB();
  return db.getAll(STORE_OPERATIONS);
}

export async function clearOperation(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_OPERATIONS, id);
}

export async function getPendingCounts(): Promise<{ transcripts: number; operations: number }> {
  const db = await getDB();
  const tx = db.transaction([STORE_TRANSCRIPTS, STORE_OPERATIONS], 'readonly');
  const [transcripts, operations] = await Promise.all([
    tx.objectStore(STORE_TRANSCRIPTS).count(),
    tx.objectStore(STORE_OPERATIONS).count(),
  ]);
  return { transcripts, operations };
}
