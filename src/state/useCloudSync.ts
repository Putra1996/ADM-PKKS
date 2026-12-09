import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { AppState } from '../lib/types';
import {
  cacheSnapshot,
  cachedSnapshot,
  CloudError,
  type CloudConfig,
  EMPTY_CLOUD,
  loadCloudConfig,
  loadSyncToken,
  pushToAllStores,
  saveCloudConfig,
  storesOf,
  saveSyncToken,
  setSyncOrigin,
} from '../lib/cloud';
import { readJson, STORAGE_KEYS } from '../lib/storage';
import { isAppState, migrate } from './seed';
import {
  builtinActive,
  mirrorBuiltin,
  probeBuiltin,
  pullShared,
  pushShared,
  resetBuiltin,
  subscribeBuiltin,
} from '../lib/builtinArchive';

export type SyncStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

/** Stable wording for the status line. */
export const LABEL: Record<'none' | 'drive' | 'generic', string> = {
  none: 'perangkat ini',
  drive: 'Google Drive',
  generic: 'Database',
};

export interface CloudSyncApi {
  config: CloudConfig;
  token: string;
  status: SyncStatus;
  message: string;
  /** Timestamp of the archive currently on screen, when known. */
  savedAt: string;
  connected: boolean;
  /** Perubahan dikirim otomatis (toko milik admin, atau arsip online bawaan). */
  autoSync: boolean;
  /** How many stores (primary + mirror) receive the archive. */
  storeCount: number;
  /** Human description of the stores, e.g. "Drive + Database". */
  storeLabel: string;
  saveConfig: (next: CloudConfig) => void;
  saveToken: (value: string) => void;
  pull: (opts?: { silent?: boolean }) => Promise<AppState | null>;
  push: (state: AppState) => Promise<boolean>;
  forget: () => void;
}

/**
 * One shared instance for the whole app.
 *
 * The sync settings are edited in Pengaturan while the boot effect in <App>
 * needs the same state; a module-level store keeps both in step without a
 * second React context. Settings come from localStorage so they survive reloads.
 */
interface SyncState {
  config: CloudConfig;
  token: string;
  status: SyncStatus;
  message: string;
  savedAt: string;
}

/**
 * Read the configuration on every render instead of freezing it in a module
 * variable: the store can be configured on one screen (or by a previous
 * session) and the boot effect must see it. `null` means "not initialised yet".
 */
let state: SyncState | null = null;

function initialState(): SyncState {
  const origin = readJson<{ at?: string } | null>(STORAGE_KEYS.origin, null);
  return {
    config: loadCloudConfig(),
    token: loadSyncToken(),
    status: 'idle',
    message: '',
    savedAt: typeof origin?.at === 'string' ? origin.at : '',
  };
}

function sameConfig(a: CloudConfig, b: CloudConfig): boolean {
  return (
    a.provider === b.provider &&
    a.location === b.location &&
    (a.key ?? '') === (b.key ?? '') &&
    (a.folderId ?? '') === (b.folderId ?? '') &&
    (a.mirror?.provider ?? 'none') === (b.mirror?.provider ?? 'none') &&
    (a.mirror?.location ?? '') === (b.mirror?.location ?? '') &&
    (a.mirror?.key ?? '') === (b.mirror?.key ?? '') &&
    Boolean(a.autoSync) === Boolean(b.autoSync)
  );
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const listeners = new Set<() => void>();
let inFlight = false;
let snapshotCache: SyncState | null = null;

function update(patch: Partial<SyncState>): void {
  state = { ...(state ?? initialState()), ...patch };
  snapshotCache = null;
  listeners.forEach((fn) => fn());
}

/**
 * Synchronise with the persisted settings and return a *stable* reference.
 * React's useSyncExternalStore re-renders forever when getSnapshot returns a
 * fresh object on every call, so the value is rebuilt only when it changes.
 */
function getSnapshot(): SyncState {
  const base = state ?? (state = initialState());
  const stored = loadCloudConfig();
  const token = loadSyncToken();
  if (!sameConfig(base.config, stored) || token !== base.token) {
    state = { ...base, config: stored, token };
  }
  const current = state ?? base;
  if (
    !snapshotCache ||
    snapshotCache.config !== current.config ||
    snapshotCache.token !== current.token ||
    snapshotCache.status !== current.status ||
    snapshotCache.message !== current.message ||
    snapshotCache.savedAt !== current.savedAt
  ) {
    snapshotCache = current;
  }
  return snapshotCache;
}

export function resetCloudSync(): void {
  state = { config: EMPTY_CLOUD, token: '', status: 'idle', message: '', savedAt: '' };
  snapshotCache = null;
  resetBuiltin();
  listeners.forEach((fn) => fn());
}

async function pull(opts: { silent?: boolean } = {}): Promise<AppState | null> {
  const current = loadCloudConfig();
  const hasStore = current.provider !== 'none' && Boolean(current.location.trim());
  // Arsip online bawaan: dipakai bila admin belum menyiapkan penyimpanan sendiri.
  if (!hasStore) await probeBuiltin();
  if (!hasStore && !builtinActive()) return null;
  if (inFlight) return null;
  inFlight = true;
  if (!opts.silent) update({ status: 'loading' });
  try {
    let snapshot: Awaited<ReturnType<typeof pullShared>> = null;
    try {
      snapshot = await pullShared();
    } catch (err) {
      // Drive/database admin gagal (token kedaluwarsa, berkas privat): pakai
      // salinan arsip online bawaan supaya perangkat ini tidak kosong.
      snapshot = await pullShared(true);
      if (!snapshot) throw err;
    }
    if (!snapshot) throw new CloudError('Belum ada arsip online yang bisa dibaca.', 'not-found');
    cacheSnapshot(snapshot);
    const at = snapshot.savedAt || new Date().toISOString();
    setSyncOrigin({ kind: 'cloud', at });
    update({ status: 'ready', message: '', savedAt: at });
    return snapshot.state;
  } catch (err) {
    update({
      status: 'error',
      message: err instanceof CloudError ? err.message : 'Gagal memuat arsip bersama.',
    });
    return null;
  } finally {
    inFlight = false;
  }
}

async function push(next: AppState): Promise<boolean> {
  const current = loadCloudConfig();
  if (current.provider === 'none' || !current.location.trim()) {
    // Tanpa penyimpanan pilihan admin, arsip tetap dikirim ke arsip online bawaan.
    await probeBuiltin();
    if (!builtinActive()) {
      update({ status: 'error', message: 'Arsip online belum tersedia di alamat ini.' });
      return false;
    }
    update({ status: 'saving' });
    const ok = await pushShared(next);
    update(
      ok
        ? { status: 'ready', message: '', savedAt: new Date().toISOString() }
        : { status: 'error', message: 'Gagal menyimpan ke arsip online.' },
    );
    return ok;
  }
  update({ status: 'saving' });
  try {
    const result = await pushToAllStores(current, next, loadSyncToken());
    // Salinan kedua di arsip online situs: HP pengawas tidak punya token Drive.
    void mirrorBuiltin(next);
    cacheSnapshot({ state: next, savedAt: result.savedAt });
    setSyncOrigin({ kind: 'cloud', at: result.savedAt });
    const partial =
      result.failed.length > 0
        ? `Tersimpan di ${result.ok.map((s) => LABEL[s.provider]).join(' + ')}, gagal di ${result.failed
            .map((f) => LABEL[f.store.provider])
            .join(' + ')}: ${result.failed[0].error.message}`
        : '';
    update({ status: partial ? 'error' : 'ready', message: partial, savedAt: result.savedAt });
    return true;
  } catch (err) {
    update({
      status: 'error',
      message: err instanceof CloudError ? err.message : 'Gagal menyimpan arsip bersama.',
    });
    return false;
  }
}

export function useCloudSync(): CloudSyncApi {
  return useCloudSyncImpl();
}

/** Stable functions for effects that should not depend on a render. */
export function pullFromStore(connected: boolean): Promise<AppState | null> {
  return connected ? pull({ silent: true }) : Promise.resolve(null);
}

export function pushToStore(next: AppState): Promise<boolean> {
  return push(next);
}

/** Local archive cached from the shared store (used as the boot state). */
export function localSnapshot(): AppState | null {
  const snap = cachedSnapshot();
  return snap?.state ?? null;
}

/** Raw local state written by the store (used when there is no snapshot). */
export function localState(): AppState | null {
  const raw = readJson<AppState | null>(STORAGE_KEYS.state, null);
  return raw && isAppState(raw) ? migrate(raw) : null;
}

function useCloudSyncImpl(): CloudSyncApi {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const saveConfig = useCallback((next: CloudConfig) => {
    saveCloudConfig(next);
    update({ config: loadCloudConfig(), message: '', status: 'idle' });
  }, []);
  const saveToken = useCallback((value: string) => {
    saveSyncToken(value);
    update({ token: value.trim() });
  }, []);
  const forget = useCallback(() => {
    saveCloudConfig({ provider: 'none', location: '' });
    saveSyncToken('');
    update({ config: EMPTY_CLOUD, token: '', status: 'idle', message: '', savedAt: '' });
  }, []);
  const stores = storesOf(snapshot.config);
  // Arsip online bawaan membuat perangkat otomatis "tersambung" tanpa setting.
  useSyncExternalStore(subscribeBuiltin, builtinActive, builtinActive);
  const online = builtinActive();
  const connected = stores.length > 0 || online;
  const autoSync = stores.length > 0 ? Boolean(snapshot.config.autoSync) : online;
  return useMemo(
    () => ({
      config: snapshot.config,
      token: snapshot.token,
      status: snapshot.status,
      message: snapshot.message,
      savedAt: snapshot.savedAt,
      connected,
      autoSync,
      storeCount: stores.length,
      storeLabel: stores.length > 0 ? stores.map((s) => LABEL[s.provider]).join(' + ') : online ? 'Arsip online' : '',
      saveConfig,
      saveToken,
      pull,
      push,
      forget,
    }),
    [snapshot, connected, autoSync, stores, saveConfig, saveToken, forget],
  );
}
