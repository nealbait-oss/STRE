import { CommentType } from '../types/stre';

const DB_NAME = 'stre_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'pending_actions';

export interface OfflineEvidenceFile {
  name: string;
  type: string;
  blob: Blob;
}

export type OfflineAction =
  | {
      id: string;
      type: 'submit_evidence';
      companyId: string;
      taskId: string;
      actorId: string;
      note: string;
      files: OfflineEvidenceFile[];
      createdAt: string;
    }
  | {
      id: string;
      type: 'add_comment';
      taskId: string;
      authorId: string;
      commentType: CommentType;
      content: string;
      createdAt: string;
    }
  | {
      id: string;
      type: 'check_in';
      companyId: string;
      userId: string;
      notes: string;
      timestampIso: string;
      createdAt: string;
    }
  | {
      id: string;
      type: 'check_out';
      companyId: string;
      userId: string;
      logId: string;
      notes: string;
      timestampIso: string;
      createdAt: string;
    };

export function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('fetch') && msg.includes('error')
  );
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este entorno.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error abriendo IndexedDB.'));
  });
}

export async function enqueueOfflineAction(action: OfflineAction): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(action);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function listPendingOfflineActions(): Promise<OfflineAction[]> {
  try {
    const db = await openOfflineDb();
    const items = await new Promise<OfflineAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result ?? []) as OfflineAction[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeOfflineAction(id: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup errors
  }
}

export async function getPendingOfflineCount(): Promise<number> {
  const list = await listPendingOfflineActions();
  return list.length;
}
