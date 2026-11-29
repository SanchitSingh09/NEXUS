/**
 * IndexedDB offline draft buffer for temporary network interruptions.
 * Stores only non-secret challenge text & structured draft fields; never credentials or tokens.
 */

export type OfflineDraftSnapshot = {
  draftId: string;
  draftVersion: number;
  title: string;
  description: string;
  workflowStage: string;
  draftState: Record<string, unknown>;
  savedAt: string;
};

const DB_NAME = "nexus_match_drafts_db";
const STORE_NAME = "draft_snapshots";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "draftId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

export async function saveOfflineDraftSnapshot(snapshot: OfflineDraftSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser blocks IndexedDB
  }
}

export async function getOfflineDraftSnapshot(draftId: string): Promise<OfflineDraftSnapshot | null> {
  try {
    const db = await openDb();
    const res = await new Promise<OfflineDraftSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(draftId);
      req.onsuccess = () => resolve((req.result as OfflineDraftSnapshot) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function clearOfflineDraftSnapshot(draftId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(draftId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
