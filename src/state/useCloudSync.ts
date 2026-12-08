import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { AppState } from '../lib/types';
import {
  cacheSnapshot,
  cachedSnapshot,
  CloudError,
  type CloudConfig,
  EMPTY_CLOUD,
  fetchCloudArchive,
  loadCloudConfig,
  loadSyncToken,
  pushCloudArchive,
  saveCloudConfig,
  saveSyncToken,
  setSyncOrigin,
} from '../lib/cloud';
import { readJson, STORAGE_KEYS } from '../lib/storage';
import { isAppState, migrate } from './seed';

export type SyncStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

export interface CloudSyncApi {
  config: CloudConfig;
  token: string;
  status: SyncStatus;
  message: string;
  /** Timestamp of the archive currently on screen, when known. */
  savedAt: string;
  connected: boolean;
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
  listeners.forEach((fn) => fn());
}

async function pull(opts: { silent?: boolean } = {}): Promise<AppState | null> {
  const current = loadCloudConfig();
  if (current.provider === 'none' || !current.location.trim()) return null;
  if (inFlight) return null;
  inFlight = true;
  if (!opts.silent) update({ status: 'loading' });
  try {
    const snapshot = await fetchCloudArchive(current);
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
    update({ status: 'error', message: 'Atur penyimpanan bersama dulu.' });
    return false;
  }
  update({ status: 'saving' });
  try {
    const snapshot = await pushCloudArchive(current, next, loadSyncToken());
    cacheSnapshot(snapshot);
    setSyncOrigin({ kind: 'cloud', at: snapshot.savedAt });
    update({ status: 'ready', message: '', savedAt: snapshot.savedAt });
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
  const connected = snapshot.config.provider !== 'none' && Boolean(snapshot.config.location.trim());
  return useMemo(
    () => ({
      config: snapshot.config,
      token: snapshot.token,
      status: snapshot.status,
      message: snapshot.message,
      savedAt: snapshot.savedAt,
      connected,
      saveConfig,
      saveToken,
      pull,
      push,
      forget,
    }),
    [snapshot, connected, saveConfig, saveToken, forget],
  );
}
