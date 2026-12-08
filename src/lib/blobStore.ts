/**
 * IndexedDB-backed store for locally uploaded PDFs/images.
 *
 * localStorage can only hold a few MB of text, so uploaded files live in
 * IndexedDB and the document record keeps a `blobKey`. Files stay on the
 * device; the archive can still link to Drive for anything that must be
 * shared with the whole school.
 */

const DB_NAME = 'adm-pkks-files';
const STORE = 'files';
const VERSION = 1;
const MAX_BYTES = 25 * 1024 * 1024; // 25 MB per file

export interface StoredFile {
  key: string;
  name: string;
  type: string;
  size: number;
  addedAt: number;
  blob: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!hasIdb()) return Promise.reject(new Error('IndexedDB tidak tersedia di peramban ini.'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka penyimpanan lokal.'));
    req.onblocked = () => reject(new Error('Penyimpanan lokal sedang dipakai tab lain.'));
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const store = transaction.objectStore(STORE);
        const request = run(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Operasi penyimpanan gagal.'));
        transaction.onabort = () => reject(transaction.error ?? new Error('Transaksi dibatalkan.'));
      }),
  );
}

export function isBlobStoreAvailable(): boolean {
  return hasIdb();
}

export async function putFile(file: File, key: string): Promise<StoredFile> {
  if (file.size > MAX_BYTES) {
    throw new Error(`Ukuran berkas melebihi batas ${Math.round(MAX_BYTES / 1024 / 1024)} MB.`);
  }
  const record: StoredFile = {
    key,
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size,
    addedAt: Date.now(),
    blob: file,
  };
  await tx('readwrite', (store) => store.put(record));
  return record;
}

export async function getFile(key: string): Promise<StoredFile | null> {
  try {
    const result = await tx<StoredFile | undefined>('readonly', (store) => store.get(key));
    return result ?? null;
  } catch {
    return null;
  }
}

export async function deleteFile(key: string): Promise<void> {
  try {
    await tx('readwrite', (store) => store.delete(key));
  } catch {
    /* ignore */
  }
}

export async function listFileKeys(): Promise<string[]> {
  try {
    const keys = await tx<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
    return keys.map(String);
  } catch {
    return [];
  }
}

export async function totalStoredBytes(): Promise<number> {
  try {
    const all = await tx<StoredFile[]>('readonly', (store) => store.getAll());
    return all.reduce((sum, f) => sum + (f.size || 0), 0);
  } catch {
    return 0;
  }
}

/** Object URL cache so the reader can display a stored blob without re-reading. */
const urlCache = new Map<string, string>();

export async function objectUrlFor(key: string): Promise<string | null> {
  const cached = urlCache.get(key);
  if (cached) return cached;
  const record = await getFile(key);
  if (!record) return null;
  const url = URL.createObjectURL(record.blob);
  urlCache.set(key, url);
  return url;
}

export function releaseObjectUrl(key: string): void {
  const url = urlCache.get(key);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(key);
  }
}
