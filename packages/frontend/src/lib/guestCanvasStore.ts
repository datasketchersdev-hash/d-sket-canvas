import { openDB, type IDBPDatabase } from 'idb';

import {
  GUEST_CANVAS_ID,
  createDefaultGuestCanvas,
  type GuestCanvasDocument,
} from '@/lib/guestCanvas';
import { loggers } from '@/lib/logger';

const DB_NAME = 'dsket-guest-canvas';
const DB_VERSION = 1;
const STORE_NAME = 'guest-canvas-v1';

const log = loggers.editor;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function loadGuestCanvas(): Promise<GuestCanvasDocument> {
  try {
    const db = await getDB();
    const saved = await db.get(STORE_NAME, GUEST_CANVAS_ID);
    return saved ?? createDefaultGuestCanvas();
  } catch (err) {
    log.warn('Failed to load guest canvas; using default canvas.', err);
    return createDefaultGuestCanvas();
  }
}

export async function saveGuestCanvas(
  canvas: Omit<GuestCanvasDocument, 'updatedAt'>,
): Promise<void> {
  try {
    const db = await getDB();
    await db.put(STORE_NAME, {
      ...canvas,
      id: GUEST_CANVAS_ID,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    log.error('Failed to save guest canvas:', err);
    throw err;
  }
}

export async function hasGuestCanvas(): Promise<boolean> {
  try {
    const db = await getDB();
    return Boolean(await db.get(STORE_NAME, GUEST_CANVAS_ID));
  } catch {
    return false;
  }
}

export async function clearGuestCanvas(): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_NAME, GUEST_CANVAS_ID);
}
